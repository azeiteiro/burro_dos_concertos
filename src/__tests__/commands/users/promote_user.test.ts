import { logAction } from "#/utils/logger";
import { roles } from "#/utils/constants";
import { promoteUserCommand } from "#/commands/users/promote_user";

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

describe("promoteUserCommand", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should reply with usage message if no id is provided", async () => {
    const ctx = createCtx("/promote");
    await promoteUserCommand(ctx as any);
    expect(ctx.reply).toHaveBeenCalledWith("❌ Usage: /promote <userId>");
  });

  it("should reply if user is not found", async () => {
    mockFirst.mockResolvedValue(null);
    const ctx = createCtx("/promote 123");
    await promoteUserCommand(ctx as any);
    expect(ctx.reply).toHaveBeenCalledWith("❌ User not found.");
  });

  it("should reply if user already has highest role", async () => {
    mockFirst.mockResolvedValue({
      id: 123,
      username: "testUser",
      role: roles[roles.length - 1],
    });

    const ctx = createCtx("/promote 123");
    await promoteUserCommand(ctx as any);
    expect(ctx.reply).toHaveBeenCalledWith("⚠️ Already at highest role.");
  });

  it("should promote user and log action", async () => {
    mockFirst.mockResolvedValue({
      id: 123,
      username: "testUser",
      role: "User",
    });

    mockUpdateFirst.mockResolvedValue({});

    const ctx = createCtx("/promote 123");
    await promoteUserCommand(ctx as any);

    const newRole = roles[roles.indexOf("User") + 1];

    expect(mockUpdateFirst).toHaveBeenCalledWith({ id: 123 }, { role: newRole });

    expect(logAction).toHaveBeenCalledWith(
      999, // the admin who executed the command
      expect.stringContaining("Promoted user")
    );

    expect(ctx.reply).toHaveBeenCalledWith(
      `✅ User testUser promoted to ${newRole} by admin with Telegram ID 999`
    );
  });

  it("should promote user without username and use ID", async () => {
    mockFirst.mockResolvedValue({
      id: 123,
      username: null,
      role: "User",
    });

    mockUpdateFirst.mockResolvedValue({});

    const ctx = createCtx("/promote 123");
    await promoteUserCommand(ctx as any);

    const newRole = roles[roles.indexOf("User") + 1];

    expect(logAction).toHaveBeenCalledWith(999, expect.stringContaining("Promoted user 123"));

    expect(ctx.reply).toHaveBeenCalledWith(
      `✅ User 123 promoted to ${newRole} by admin with Telegram ID 999`
    );
  });

  it("should handle undefined message text", async () => {
    const ctx = {
      message: undefined,
      reply: jest.fn(),
      from: { id: 999 },
    };

    await promoteUserCommand(ctx as any);
    expect(ctx.reply).toHaveBeenCalledWith("❌ Usage: /promote <userId>");
  });
});
