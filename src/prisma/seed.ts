import { db } from "./db.js";

async function main() {
  // Create a user (no-op if it already exists)
  const user = await db.orm.public.User.upsert({
    conflictOn: ["telegramId"],
    update: {},
    create: {
      telegramId: BigInt(123456789),
      username: "danielazeiteiro",
      firstName: "Daniel",
      lastName: "Azeiteiro",
      languageCode: "pt",
    },
  });

  // Create a concert
  const concert = await db.orm.public.Concert.create({
    artistName: "Arctic Monkeys",
    venue: "Altice Arena, Lisbon",
    concertDate: new Date("2025-12-01"),
    url: "https://example.com",
    userId: user.id,
    notes: "Tour 2025 kickoff show!",
  });

  console.log("✅ Seed complete!");
  console.log({ user, concert });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await db.close();
  });
