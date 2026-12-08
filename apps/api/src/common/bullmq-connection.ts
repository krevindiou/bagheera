import { ConfigService } from '@nestjs/config';
import type { Redis as IORedis } from 'ioredis';
import { createValkeyClient } from './valkey-client.js';

/**
 * A Valkey connection for BullMQ, with `maxRetriesPerRequest: null` as
 * BullMQ requires for Workers.
 */
export function createBullmqConnection(config: ConfigService): IORedis {
  return createValkeyClient(config, undefined, { maxRetriesPerRequest: null });
}
