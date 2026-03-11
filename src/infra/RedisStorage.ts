import 'reflect-metadata';
import Redis from 'ioredis';
import { inject, registry, singleton } from 'tsyringe';
import { Logger } from '@smithy/types';
import { logger } from '../Logger';
import { ConfigurationValueProvider } from '../config/ConfigurationValueProvider';

@registry([
    {
        token: 'Logger',
        useValue: logger
    },
    {
        token: 'RedisClient',
        useFactory: (c) => {
            const url = c.resolve(ConfigurationValueProvider).getRedisUrl();
            if (!url || typeof url !== 'string') {
                throw new Error(
                    `[RedisStorage] Invalid Redis URL: ${url}. Ensure config is loaded!`
                );
            }
            return new Redis(url);
        }
    }
])
@singleton()
export default class RedisStorage {
    constructor(
        @inject('RedisClient') private readonly client: Redis,
        @inject('logger') private readonly logger: Logger
    ) {
        this.setupErrorHandling();
    }

    public async init(): Promise<void> {
        if (this.client.status === 'wait' || this.client.status === 'close') {
            this.logger.info('[RedisStorage] Connecting to Redis');
            await this.client.connect();
        }
    }

    private setupErrorHandling() {
        this.client.on('error', (err) => {
            this.logger.error({ err }, '[RedisStorage] Redis Client Error');
        });

        this.client.on('connect', () => {
            this.logger.info('[RedisStorage] Redis connected');
        });

        this.client.on('reconnecting', () => {
            this.logger.warn('[RedisStorage] Redis is reconnecting');
        });
    }

    public async dispose(): Promise<void> {
        if (this.client.status !== 'end') {
            this.logger.info('[RedisStorage] Disposing from Redis');
            await this.client.quit();
        }
    }

    public get clientInstance(): Redis {
        return this.client;
    }

    public async set(
        key: string,
        value: string,
        ttlSeconds?: number
    ): Promise<void> {
        try {
            if (ttlSeconds) {
                await this.client.set(key, value, 'EX', ttlSeconds);
            } else {
                await this.client.set(key, value);
            }
        } catch (err) {
            this.logger.error({ err, key }, '[RedisStorage] Failed to set key');
            throw err;
        }
    }

    public async get(key: string): Promise<string | null> {
        try {
            return await this.client.get(key);
        } catch (err) {
            this.logger.error({ err, key }, '[RedisStorage] Failed to get key');
            throw err;
        }
    }

    public async del(key: string): Promise<void> {
        try {
            await this.client.del(key);
        } catch (err) {
            this.logger.error(
                { err, key },
                '[RedisStorage] Failed to delete key'
            );
            throw err;
        }
    }

    public async exists(key: string): Promise<boolean> {
        const result = await this.client.exists(key);
        return result === 1;
    }
}
