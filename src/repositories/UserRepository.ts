import 'reflect-metadata';
import { Collection, Document } from 'mongodb';
import { inject, singleton } from 'tsyringe';
import MongoStorage from '../infra/MongoStorage';

export interface UserDoc extends Document {
    _id?: string;
    numberOfRuns: number;
    numberOfEvents: number;
    numberOfItemsScraped: number;
    updatedAt: Date;
}


@singleton()
export class UserRepository {
    private readonly collectionName = 'users';

    constructor(
        @inject(MongoStorage) private readonly storage: MongoStorage
    ) {}

    public get instance(): Collection<UserDoc> {
        return this.storage.getCollection<UserDoc>(this.collectionName);
    }
}