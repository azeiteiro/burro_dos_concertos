import startCommand from "#/commands/start";
import { syncUserProfilePhoto } from "#/services/profilePhotoService";

// Prisma 8: User.where({ telegramId }).first() and User.create(data)
const mockFirst = jest.fn();
const mockCreate = jest.fn();
jest.mock("#/prisma/db", () => ({
  db: {
    orm: {
      public: {
        User: {
          where: (filter: unknown) => ({ first: () => mockFirst(filter) }),
          create: (data: unknown) => mockCreate(data),
        },
      },
    },
  },
}));

jest.mock("#/config/logger");
jest.mock("#/services/profilePhotoService", () => ({
  syncUserProfilePhoto: jest.fn(),
}));

describe("startCommand", () => {
  let ctx: any;

  beforeEach(() => {
    jest.clearAllMocks();
    ctx = {
      from: { id: 123, username: "test", first_name: "TestUser", last_name: "User" },
      reply: jest.fn(),
      api: {},
    };
  });

  it("replies with already_registered if user exists", async () => {
    mockFirst.mockResolvedValue({ id: 1 });
    await startCommand(ctx);
    expect(ctx.reply).toHaveBeenCalledWith("You are already registered!");
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("creates a new user without storing any Telegram file URL", async () => {
    const createdUser = { id: 1 };
    mockFirst.mockResolvedValue(null);
    mockCreate.mockResolvedValue(createdUser);

    await startCommand(ctx);

    expect(mockFirst).toHaveBeenCalledWith({ telegramId: BigInt(123) });
    expect(mockCreate).toHaveBeenCalledWith({
      telegramId: BigInt(123),
      username: "test",
      firstName: "TestUser",
      lastName: "User",
    });
    expect(ctx.reply).toHaveBeenCalledWith(
      "Welcome, TestUser! You have been registered successfully."
    );
  });

  it("syncs the profile photo through the R2 service after registering", async () => {
    const createdUser = { id: 1 };
    mockFirst.mockResolvedValue(null);
    mockCreate.mockResolvedValue(createdUser);

    await startCommand(ctx);

    expect(syncUserProfilePhoto).toHaveBeenCalledWith(ctx.api, createdUser);
  });

  it("defaults firstName to 'friend' if missing", async () => {
    ctx.from.first_name = undefined;
    mockFirst.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: 1 });

    await startCommand(ctx);

    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ firstName: "friend" }));
  });

  it("still registers the user if profile photo sync fails", async () => {
    mockFirst.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: 1 });
    (syncUserProfilePhoto as jest.Mock).mockRejectedValue(new Error("R2 down"));

    await expect(startCommand(ctx)).resolves.not.toThrow();

    expect(ctx.reply).toHaveBeenCalledWith(
      "Welcome, TestUser! You have been registered successfully."
    );
  });
});
