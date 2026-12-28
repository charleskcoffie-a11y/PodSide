import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const { count } = await prisma.admin.deleteMany()
console.log(count ? 'Admin login removed.' : 'There was no admin login to remove.')
console.log('Restart the server, then log in with admin / admin within one hour to set up a new one.')
await prisma.$disconnect()
