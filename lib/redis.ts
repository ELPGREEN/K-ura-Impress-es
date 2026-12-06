/**
 * Cliente Upstash Redis para módulos TypeScript/Next.js.
 * O runtime atual (/api em JavaScript serverless) usa `api/_lib/redis.js`.
 * As variáveis UPSTASH_REDIS_REST_URL/TOKEN já estão configuradas.
 */
import { Redis } from '@upstash/redis'

export const redis = Redis.fromEnv()
