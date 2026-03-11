import 'reflect-metadata';
import { BufferedMongoIncrements } from './service/BufferedMongoIncrements';
import { container } from 'tsyringe';
import { logger } from './Logger';
import MongoStorage from './infra/MongoStorage';
import RedisStorage from './infra/RedisStorage';
import { ConfigurationValueProvider } from './config/ConfigurationValueProvider';

container.register('logger', { useValue: logger });

const Apify = async () => {
    try {
        const configProvider = container.resolve(ConfigurationValueProvider);
        const mongoStorage = container.resolve(MongoStorage);
        await mongoStorage.init(
            configProvider.getMongoDbName(),
            configProvider.getMongoDbCollection()
        );

        const redisStorage = container.resolve(RedisStorage);
        await redisStorage.init();

        const usersBufferedIncrements = container.resolve(
            BufferedMongoIncrements
        );

        usersBufferedIncrements.init();
        // ID of some user
        const USER_ID = 'xxldnieojRj33DDijp';
        incr(usersBufferedIncrements, USER_ID);
        setInterval(async () => {
            incr(usersBufferedIncrements, USER_ID);
        }, 30 * 1000);
    } catch (err) {
        logger.error({ err }, 'Error');
        process.exit(1);
    }
};

const incr = async (usersBufferedIncrements, USER_ID) => {
    // These updates are being buffered in the Redis and after 5 minutes the
    // BufferedMongoIncrements class will update them in the DB.
    await usersBufferedIncrements.increment(USER_ID, 'numberOfRuns', 100);
    await usersBufferedIncrements.increment(USER_ID, 'numberOfRuns', -5);
    await usersBufferedIncrements.increment(
        USER_ID,
        'numberOfItemsScraped',
        20
    );

    // Class should support negative numbers
    await usersBufferedIncrements.increment(USER_ID, 'numberOfEvents', -2);
};

Apify();
