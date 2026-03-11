import { inject, registry, singleton } from 'tsyringe';
import { logger } from '../Logger';
import { Logger } from '@smithy/types';
import dotenv from 'dotenv';

dotenv.config();

@singleton()
@registry([
  {
    token: 'logger',
    useFactory: () => logger,
  },
])
export class ConfigurationValueProvider {
  constructor(@inject('logger') private readonly logger: Logger) {}

  getMongoDbUrl(): string {
    return this.getConfigurationValue('MONGO_DB_URL');
  }

  getMongoDbName(): string {
    return this.getConfigurationValue('MONGO_DB_NAME');
  }

  getMongoDbCollection(): string {
    return this.getConfigurationValue('MONGO_DB_COLLECTION');
  }
  
  getRedisUrl(): string {
    return this.getConfigurationValue('REDIS_URL');
  }

  
  private getConfigurationValue(configurationValue: string): string {
    this.logger.info(`[ConfigurationValueProvider] getConfigurationValue configurationValue ${configurationValue}`);
    const value = process.env[configurationValue];
    this.logger.info(`[ConfigurationValueProvider] getConfigurationValue value ${value}`);
    if (!value) {
      throw new Error(`${configurationValue} env variable not defined or empty`);
    }

    return value;
  }
}
