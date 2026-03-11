import { MongoClient, Db, Document } from 'mongodb';
import { inject, instanceCachingFactory, registry, singleton } from 'tsyringe';
import { Logger } from '@smithy/types';
import { ConfigurationValueProvider } from '../config/ConfigurationValueProvider';
import { logger } from '../Logger';

@registry([
    {
        token: 'logger',
        useFactory: () => logger
    },
    {
        token: 'MongoClient',
        useFactory: instanceCachingFactory<MongoClient>(
            (c) =>
                new MongoClient(
                    c.resolve(ConfigurationValueProvider).getMongoDbUrl()
                )
        )
    }
])
@singleton()
export default class MongoStorage {
    private database?: Db;

    constructor(
        @inject('MongoClient') private readonly client: MongoClient,
        @inject('logger') private readonly logger: Logger
    ) {
        this.setupErrorHandling();
    }

    private setupErrorHandling(): void {
        this.client.on('error', (err) => {
            this.logger.error({ err }, '[MongoStorage] MongoDB Client Error');
        });

        this.client.on('connectionClosed', () => {
            this.logger.warn('[MongoStorage] MongoDB connection closed');
        });
    }

    public async init(dbName: string, collectionName?: string): Promise<void> {
        if (!this.database) {
            await this.client.connect();
            this.database = this.client.db(dbName);
            this.logger.info({ dbName }, '[MongoStorage] Connected to MongoDB');
            if (collectionName) {
                await this.ensureCollection(collectionName);
            }
        }
    }

    private async ensureCollection(collectionName: string): Promise<void> {
        if (!this.database) return;

        try {
            const collections = await this.database.listCollections({ name: collectionName }).toArray();
            const collectionExists = collections.length > 0;

            if (collectionExists) {
                this.logger.info({ collectionName }, '[MongoStorage] Collection already exists.');
            } else {
                this.logger.info(
                    { collectionName }, 
                    '[MongoStorage] Collection does not exist. Creating it now.'
                );
                await this.database.createCollection(collectionName);
                this.logger.info({ collectionName }, '[MongoStorage] Collection created successfully.');
            }
        } catch (error) {
            this.logger.error(
                { error, collectionName }, 
                '[MongoStorage] Failed to ensure collection existence'
            );
            throw error;
        }
    }

    public async dispose(): Promise<void> {
        await this.client.close();
        this.logger.info('[MongoStorage] MongoDB connection closed');
    }

    public getCollection<T extends Document = any>(name: string) {
        if (!this.database) {
            throw new Error(
                '[MongoStorage] Database not initialized. Call init function first.'
            );
        }
        return this.database.collection<T>(name);
    }
}