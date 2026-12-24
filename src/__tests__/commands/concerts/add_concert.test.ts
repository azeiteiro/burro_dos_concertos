// Prisma 8: User.upsert({ conflictOn, update, create })
const mockUpsert = jest.fn();
jest.mock("#/prisma/db", () => ({
  db: { orm: { public: { User: { upsert: (input: unknown) => mockUpsert(input) } } } },
}));

import { addConcertCommand } from "#/commands/concerts/add_concert";

describe("addConcertCommand", () => {
  let ctx: any;

  beforeEach(() => {
    ctx = {
      reply: jest.fn(),
      from: {
        id: 123,
        username: "test",
        first_name: "Test",
        last_name: "User",
        language_code: "en",
      },
      conversation: { enter: jest.fn() },
    };
  });

  it("replies error if ctx.from is missing", async () => {
    ctx.from = undefined;
    await addConcertCommand(ctx);
    expect(ctx.reply).toHaveBeenCalledWith("❌ Could not identify user.");
  });

  it("upserts user and enters conversation", async () => {
    mockUpsert.mockResolvedValue({ id: 1 });

    await addConcertCommand(ctx);

    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        conflictOn: ["telegramId"],
      })
    );
    expect(ctx.conversation.enter).toHaveBeenCalledWith("addConcertConversation", { dbUserId: 1 });
  });
});
