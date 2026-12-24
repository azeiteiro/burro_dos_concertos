import { logAction } from "#/utils/logger";
import { roles } from "#/utils/constants";
import { demoteUserCommand } from "#/commands/users/demote_user";

// Prisma 8: User.where({ ... }).first() / .updateFirst(data)
const mockFirst = jest.fn();
const mockUpdateFirst = jest.fn();
jest.mock("#/prisma/db", () => ({
  db: {
    orm: {
      public: {
        User: {
          where: (filter: unknown) => ({
            first: () => mockFirst(filter),
            updateFirst: (data: unknown) => mockUpdateFirst(filter, data),
          }),
        },
      },
    },
  },
}));

jest.mock("#/utils/logger", () => ({
  logAction: jest.fn(),
}));

const createCtx = (text: string) => ({
  message: { text },
  reply: jest.fn(),
  from: { id: 999, username: "adminUser" },
});

describe("demoteUserCommand", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should reply with usage message if no id is provided", async () => {
    const ctx = createCtx("/demote");
    await demoteUserCommand(ctx as any);
    expect(ctx.reply).toHaveBeenCalledWith("❌ Usage: /demote <userId>");
  });

  it("should reply if user is not found", async () => {
    mockFirst.mockResolvedValue(null);
    const ctx = createCtx("/demote 123");
    await demoteUserCommand(ctx as any);
    expect(ctx.reply).toHaveBeenCalledWith("❌ User not found.");
  });

  it("should reply if user already has the lowest role", async () => {
    mockFirst.mockResolvedValue({
      id: 123,
      username: "testUser",
      role: roles[0], // "User"
    });

    const ctx = createCtx("/demote 123");
    await demoteUserCommand(ctx as any);

    expect(ctx.reply).toHaveBeenCalledWith("⚠️ Already at lowest role.");
  });

  it("should prevent self-demotion", async () => {
    mockFirst.mockResolvedValue({
      id: 456,
      username: "adminUser",
      telegramId: BigInt(999), // same as ctx.from.id
      role: roles[2], // Admin
    });

    const ctx = createCtx("/demote 456");
    await demoteUserCommand(ctx as any);

    expect(ctx.reply).toHaveBeenCalledWith("❌ You cannot demote yourself.");
    expect(mockUpdateFirst).not.toHaveBeenCalled();
  });

  it("should demote user and log action", async () => {
    mockFirst.mockResolvedValue({
      id: 123,
      username: "testUser",
      role: roles[2], // e.g. Moderator
    });

    mockUpdateFirst.mockResolvedValue({});

    const ctx = createCtx("/demote 123");
    await demoteUserCommand(ctx as any);

    const newRole = roles[1]; // one below Moderator (Admin if roles = [User, Admin, Moderator, SuperAdmin])

    expect(mockUpdateFirst).toHaveBeenCalledWith({ id: 123 }, { role: newRole });

    expect(logAction).toHaveBeenCalledWith(
      999, // the admin Telegram ID
      expect.stringContaining("Demoted user testUser")
    );

    expect(ctx.reply).toHaveBeenCalledWith(
      `✅ User testUser demoted to ${newRole} by admin with Telegram ID 999`
    );
  });

  it("should demote user without username and use ID", async () => {
    mockFirst.mockResolvedValue({
      id: 123,
      username: null,
      telegramId: BigInt(456), // different from actor
      role: roles[2],
    });

    mockUpdateFirst.mockResolvedValue({});

    const ctx = createCtx("/demote 123");
    await demoteUserCommand(ctx as any);

    const newRole = roles[1];

    expect(logAction).toHaveBeenCalledWith(999, expect.stringContaining("Demoted user 123"));

    expect(ctx.reply).toHaveBeenCalledWith(
      `✅ User 123 demoted to ${newRole} by admin with Telegram ID 999`
    );
  });

  it("should handle undefined message text", async () => {
    const ctx = {
      message: undefined,
      reply: jest.fn(),
      from: { id: 999 },
    };

    await demoteUserCommand(ctx as any);
    expect(ctx.reply).toHaveBeenCalledWith("❌ Usage: /demote <userId>");
  });
});
