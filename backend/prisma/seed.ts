import { openDatabase } from '../src/services/database.js'
import { PrismaEventStore } from '../src/services/prismaEventStore.js'
import { createDemoMatch } from '../src/services/matchEngine.js'
import { loadConfig } from '../src/config/env.js'

const db = openDatabase(loadConfig().DATABASE_URL)
try {
  await new PrismaEventStore(db).initialize(createDemoMatch())
  console.log('Demo match ready.')
} finally {
  await db.$disconnect()
}
