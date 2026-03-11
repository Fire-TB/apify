<p align="center">
  <a href="https://www.icewarp.com" rel="noopener">
 <img width=300px height=150px src="https://shorturl.at/1KCoV" alt="React logo"></a>
</p>

---

## 📝 Table of Contents

- [🤔 Apify backend challenge ](#-apify-backend-challenge-)
  - [❗ Task specification ](#-task-specification-)
  - [💡 Requirements ](#-requirements-)
  - [💭 Solution process ](#-solution-process-)
  - [🟩 Implementation ](#-implementation-)
    - [🟥 Redis Notes ](#-redis-notes-)
    - [❕ ENV Notes ](#-env-notes-)
    - [👷 Mongo connection ](#-mongo-connection-)
    - [👷 Mongo createDBAndCollection ](#-mongo-createdbandcollection-)
    - [](#)
    - [👷 Redis connection ](#-redis-connection-)
    - [👷 Apify call ](#-apify-call-)
    - [👷 BufferedMongoIncrements ](#-bufferedmongoincrements-)
    - [👷 Testing ](#-testing-)
    - [🔮 Usefull links 🤖 ](#-usefull-links--)

---

# 🤔 Apify backend challenge <a name = "apify_backend_challenge"></a>

At Apify, we use MongoDB as our main database, and we store there, among others, the metadata about our users and their jobs. Each document in MongoDB representing a user has a couple of counters (integers), for example:

- `user.numberOfRuns`
- `user.numberOfEvents`
- `user.numberOfItemsScraped`

These counters are updated thousands of times per second from hundreds of servers, which could easily overload MongoDB. Therefore we need to buffer these updates using an in-memory cache (Redis), and update the MongoDB database just once every few seconds with the accumulated values of those increments.

## ❗ Task specification <a name = "task_spec"></a>

The goal of this task is to implement a class `BufferedMongoIncrements`, which will buffer the increments made to fields of documents in a given MongoDB collection in Redis, and flush all the buffered increments to all documents to MongoDB at once, only once every given interval:

```js
const usersBufferedIncrements = new BufferedMongoIncrements(
    mongodbClient.collection('users'),
    redisClient,
    5 * 60 * 1000, // 5 minutes
);

// ID of some user
const USER_ID = 'xxldnieojRj33DDijp';

// These updates are being buffered in the Redis and after 5 minutes the
// BufferedMongoIncrements class will update them in the DB.
await usersBufferedIncrements.increment(USER_ID, 'numberOfRuns', 100);
await usersBufferedIncrements.increment(USER_ID, 'numberOfRuns', 5);
await usersBufferedIncrements.increment(USER_ID, 'numberOfItemsScraped', 20);

// Class should support negative numbers
await usersBufferedIncrements.increment(USER_ID, 'numberOfEvents', -2);
```

Note that you can have multiple instances of the `BufferedMongoIncrements` class, either in the same process, or each running on a separate server, but sharing the same Redis and MongoDB.
In this case the flush to MongoDB should happen still only once per the specified period, and if separate instances of `BufferedMongoIncrements` try to flush the buffered updates to MongoDB at the same time, the flush should happen only once, and nothing should break.

## 💡 Requirements <a name = "req"></a>

The task is a Node.js & Typescript project, using Docker to provide the MongoDB and Redis instances needed for testing. You'll therefore need Node.js and Docker installed to solve it.

## 💭 Solution process <a name = "sol"></a>

1. start Docker and run `docker compose up` to spin up the MongoDB and Redis containers
2. run `npm install` to install the required dependencies
3. write your solution 👨‍💻
    - the code for the `BufferedMongoIncrements` class should go to `./src/bufferedMongoIncrements.ts`
4. run `npm run test` to validate the solution
    - the tests are located in `./test/bufferedMongoIncrements.test.ts` if you want to take a look at what is being tested
5. submit your solution as a PR to the GitHub repository, and let us know

---

## 🟩 Implementation <a name = "Implementation"></a>

### 🟥 Redis Notes <a name = "red"></a>

Redis supports 9 data types.
(String, Hash, List, Set, Sorted set, Stream, Bitmap Bitfield, Geospatial)
You need to know what type of value that a key maps to, as for each data type, the command to retrieve it is different.

Here are some commands to retrieve key value(s):
` if value is of type string -> GET <key>`
`if value is of type hash -> HGET or HMGET or HGETALL <key>`
`if value is of type lists -> lrange <key> <start> <end>`
` if value is of type sets -> smembers <key>`
`if value is of type sorted sets -> ZRANGEBYSCORE <key> <min> <max> `
`if value is of type stream -> xread count <count> streams <key> <ID>  `

### ❕ ENV Notes <a name = "env"></a>

Create `.env` file locally with values from `.env.example` file.

### 👷 Mongo connection <a name = "mongo"></a>

This code represents connection to the mongoDB

```js
import { MongoClient } from 'mongodb';
import dotenv from 'dotenv';

dotenv.config();

const protocol = process.env.MONGO_PROTOCOL || 'mongodb';
const host = process.env.MONGO_HOST || 'localhost';
const port = process.env.MONGO_PORT || '27017';
const mongoUri = `${protocol}://${host}:${port}`;
const client = new MongoClient(mongoUri);

async function initMongoDb() {
    try {
        await client.connect();
        console.log('Connected successfully to mongoDB server');
        return client;
    } catch (error) {
        console.error('Something went wrong', error);
        throw new Error(error);
    }
}

async function disconnectMonogDB() {
    try {
        await client.close();
        console.log('Mmongo Client Disconnected');
    } catch (error) {
        console.error('Something went wrong', error);
        throw new Error(error);
    }
}

async function getMongoCollection(client:MongoClient, database:string, collectionName:string) {
    try {
        const mongoDB = client.db(database)
        const collection = mongoDB.collection(collectionName);
        console.log(collection);
        return collection
    } catch (error) {
        console.error('Something went wrong', error);
        throw new Error(error);
    }
}

export { initMongoDb, disconnectMonogDB, getMongoCollection };
```

### 👷 Mongo createDBAndCollection <a name = "mongo2"></a>

This code is creating specified collection, if it does not exist in mongoDB.

###

```JS
import { initMongoDb } from '.';

async function createDbAndCollection(dbName: string, collectionName: string) {
    try {
        const client = await initMongoDb()
        const adminDb = client.db().admin();
        const databases = await adminDb.listDatabases();
        const dbExists = databases.databases.some((db) => db.name === dbName);

        if (!dbExists)
            console.log(`Database "${dbName}" does not exist. It will be created automatically.`);

        const db = client.db(dbName);
        const collections = await db.listCollections().toArray();
        const collectionExists = collections.some((col) => col.name === collectionName);

        if (!collectionExists) {
            console.log(`Collection "${collectionName}" does not exist. Creating it now.`);
            await db.createCollection(collectionName);
            console.log(`Collection "${collectionName}" created successfully.`);
        } else {
            console.log(`Collection "${collectionName}" already exists.`);
        }
        return client
    } catch (error) {
        console.error('An error occurred while creating the database or collection:', error);
    }
}

export default createDbAndCollection

```

### 👷 Redis connection <a name = "con"></a>

This code represents connection to the Redis database

```js
import dotenv from 'dotenv';
import Redis from 'ioredis';

dotenv.config();

const protocol = process.env.REDIS_PROTOCOL || 'redis';
const host = process.env.HOST || 'localhost';
const port = process.env.REDIS_PORT || '6379';

async function initRedis() {
    const redis = new Redis({
        protocol: protocol,
        host: host,
        port: port
    });
    redis.on('connect', () => {
        console.log('Connected to Redis!');
    });

    redis.on('error', (err) => {
        console.error('Redis error:', err);
    });

    return redis;
}

export { initRedis };
```

### 👷 Apify call <a name = "apify"></a>

In this case I have decided to call flush function here outside of usersBufferedIncrements class. This approach simulates the server, where data in Redis are flushed every 5 minutes to the mongoDB. Because of that, I had to change our test to test my solution.

```JS
import { BufferedMongoIncrements } from './bufferedMongoIncrements';
import { getMongoCollection } from './mongo';
import dotenv from 'dotenv';
import { initRedis } from './redis';
import createDbAndCollection from './mongo/createDBAndCollection';

dotenv.config();

const database = process.env.MONGO_DB || 'admin';
const collectionName = 'users'

const Apify = async () => {
    // check if mongoDB or collection exist
    const client = await createDbAndCollection(database,collectionName)
    const collection = await getMongoCollection(client, database,collectionName);
    const redisClient = await initRedis();
    const flushIntervalMillis = 5 * 60 * 1000; // 5 minutes
    // const flushIntervalMillis = 10 * 1000; // 30 seconds for testing

    const usersBufferedIncrements = new BufferedMongoIncrements(
        collection,
        redisClient,
        flushIntervalMillis
    );

    // ID of some user
    const USER_ID = 'xxldnieojRj33DDijp';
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
```

### 👷 BufferedMongoIncrements <a name = "incr"></a>

This schema represents most complex logic of the assignment called flush functions. This function flusing all data from Redis to mongo once per specified miliseconds. (Simple version)

<img width=auto height=auto src="./Apify.drawio.png" alt="React logo"></a>

### 👷 Testing <a name = "testing"></a>

```
🟩 PASS 🟩 test/bufferedMongoIncrements.test.ts (21.844 s)
  BufferedMongoIncrements
    √ works in a single instance (3815 ms)
    √ flushes all increments at the same time (1102 ms)
    √ works if multiple instances call increment concurrently (7451 ms)

Test Suites: 1 passed, 1 total
Tests:       3 passed, 3 total
Snapshots:   0 total
Time:        23.94 s
Ran all test suites.
```

### 🔮 Usefull links 🤖 <a name = "links"></a>

1. https://semaphoreci.com/blog/nodejs-caching-layer-redis
2. https://blog.appsignal.com/2023/11/15/how-to-optimize-mongodb-performance-for-nodejs.html
3. https://medium.com/@na.mazaheri/using-redis-as-a-cache-for-mongodb-with-node-js-aaf303cfb513
4. https://stackoverflow.com/questions/37953019/wrongtype-operation-against-a-key-holding-the-wrong-kind-of-value-php
5. https://redis.io/docs/latest/develop/data-types/
6. https://www.mongodb.com/docs/drivers/node/current/fundamentals/crud/write-operations/upsert/



https://github.com/apify-projects/hiring-be-filip-reichl/commit/0ba4f8c1ecdd7c3338d689ed4f8364a5c67b1759#diff-a2a171449d862fe29692ce031981047d7ab755ae7f84c707aef80701b3ea0c80


![1773093609969](image/README/1773093609969.png)!