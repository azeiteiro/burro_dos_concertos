import { listUsersCommand } from "#/commands/users/list_users";

// Prisma 8: User.orderBy((u) => u.id.asc()).all()
const mockAll = jest.fn();
const mockOrderBy = jest.fn();
jest.mock("#/prisma/db", () => {
  const columns = new Proxy({}, { get: (_t, col) => ({ asc: () => `${String(col)}:asc` }) });
  const User = {
    orderBy: (cb: (c: unknown) => unknown) => {
      mockOrderBy(cb(columns));
      return { all: () => mockAll() };
    },
  };
  return { db: { orm: { public: { User } } } };
});

const createCtx = () => ({
  reply: jest.fn(),
});

describe("listUsersCommand", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should reply with 'No users found.' if there are no users", async () => {
    mockAll.mockResolvedValue([]);

    const ctx = createCtx();
    await listUsersCommand(ctx as any);

    expect(mockOrderBy).toHaveBeenCalledWith("id:asc");
    expect(ctx.reply).toHaveBeenCalledWith("No users found.");
  });

  it("should list all users with their roles", async () => {
    const mockUsers = [
      { id: 1, username: "superman", role: "SuperAdmin" },
      { id: 2, username: "batman", role: "Admin" },
      { id: 3, username: null, role: null },
    ];

    mockAll.mockResolvedValue(mockUsers);

    const ctx = createCtx();
    await listUsersCommand(ctx as any);

    const expectedMessage =
      "👥 Users list:\n\n" +
      "• superman (ID: 1) — Role: SuperAdmin\n" +
      "• batman (ID: 2) — Role: Admin\n" +
      "• Unknown (ID: 3) — Role: User\n";

    expect(mockOrderBy).toHaveBeenCalledWith("id:asc");
    expect(ctx.reply).toHaveBeenCalledWith(expectedMessage);
  });
});
