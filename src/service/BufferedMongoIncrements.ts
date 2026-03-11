import 'reflect-metadata';
import { inject, singleton } from 'tsyringe';
import { AnyBulkWriteOperation } from 'mongodb';
import { logger } from '../Logger';
import RedisStorage from '../infra/RedisStorage';
import { UserRepository, UserDoc } from '../repositories/UserRepository';

@singleton()
export class BufferedMongoIncrements {
    private readonly redisSetKey: string;
    private readonly lockKey: string;
    private readonly collectionName = 'users';
    private flushTimer?: NodeJS.Timeout;

    constructor(
        @inject(UserRepository) private readonly userRepository: any,
        @inject(RedisStorage) private readonly redis: any,
        private readonly flushIntervalMillis = 10 * 1000,
    ) {
        this.redisSetKey = `buffered:dirty:${this.collectionName}`;
        this.lockKey = `buffered:lock:${this.collectionName}`;
        this.startFlushTimer();
    }

    private get redisClient() {
        return this.redis.clientInstance || this.redis;
    }

    private getHashKey(id: string): string {
        return `buffered:values:${this.collectionName}:${id}`;
    }

    private startFlushTimer() {
        if (this.flushTimer) return;
        this.flushTimer = setInterval(async () => {
            try {
                await this.flush();
            } catch (err) {
                logger.error({ err }, '[BufferedMongoIncrements] Periodic flush failed');
            }
        }, this.flushIntervalMillis);
    }

    public async init(): Promise<void> {
        this.startFlushTimer();
    }

    public async increment(id: string, field: string, value: number): Promise<void> {
        await this.redisClient
            .multi()
            .sadd(this.redisSetKey, id.toString())
            .hincrby(this.getHashKey(id.toString()), field, value)
            .exec();
    }

    public async flush(): Promise<void> {
        const collection = this.userRepository.instance || this.userRepository;
        
        if (!collection || typeof collection.bulkWrite !== 'function') {
            logger.warn('[BufferedMongoIncrements] Repository instance not ready, skipping flush');
            return;
        }

        const acquiredLock = await this.redisClient.set(
            this.lockKey,
            'locked',
            'PX',
            Math.max(this.flushIntervalMillis - 100, 500),
            'NX'
        );

        if (acquiredLock !== 'OK') return;

        const processingSetKey = `${this.redisSetKey}:processing`;

        try {
            const ids = await this.redisClient.smembers(this.redisSetKey);
            if (!ids || ids.length === 0) return;

            await this.redisClient.rename(this.redisSetKey, processingSetKey);
            
            const bulkOps: AnyBulkWriteOperation<UserDoc>[] = [];

            for (const id of ids) {
                const hashKey = this.getHashKey(id);
                const results = await this.redisClient.multi().hgetall(hashKey).del(hashKey).exec();
                
                const increments = results?.[0]?.[1] as Record<string, string>;

                if (increments && Object.keys(increments).length > 0) {
                    const incObject: Record<string, number> = {};
                    for (const [field, val] of Object.entries(increments)) {
                        incObject[field] = parseInt(val, 10);
                    }

                    bulkOps.push({
                        updateOne: {
                            filter: { _id: id },
                            update: { $inc: incObject },
                            upsert: true
                        }
                    });
                }
            }

            if (bulkOps.length > 0) {
                await collection.bulkWrite(bulkOps);
                logger.info({ count: bulkOps.length }, '[BufferedMongoIncrements] Data flushed');
            }

            await this.redisClient.del(processingSetKey);
        } finally {
            await this.redisClient.del(this.lockKey);
        }
    }

    public destroy() {
        if (this.flushTimer) {
            clearInterval(this.flushTimer);
            this.flushTimer = undefined;
        }
    }
}