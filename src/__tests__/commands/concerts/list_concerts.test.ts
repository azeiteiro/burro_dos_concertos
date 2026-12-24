// __tests__/list_concerts.test.ts
import { createMockUser, createMockConcert } from "#/__tests__/mocks/prismaMocks";
import { listConcertsCommand } from "#/commands/concerts/list_concerts";

// Prisma 8: Concert.where(cb).include("user").orderBy([...]).all()
const mockAll = jest.fn();
const mockWhere = jest.fn();
const mockInclude = jest.fn();
const mockOrderBy = jest.fn();
jest.mock("#/prisma/db", () => {
  const columns = new Proxy(
    {},
    {
      get: (_t, col) => ({
        gte: (v: unknown) => `${String(col)}>=${String(v)}`,
        asc: () => `${String(col)}:asc`,
      }),
    }
  );
  const chain = {
    where: (cb: (c: unknown) => unknown) => {
      mockWhere(cb(columns));
      return chain;
    },
    include: (rel: string) => {
      mockInclude(rel);
      return chain;
    },
    orderBy: (cbs: Array<(c: unknown) => unknown>) => {
      mockOrderBy(cbs.map((cb) => cb(columns)));
      return chain;
    },
    all: () => mockAll(),
  };
  return { db: { orm: { public: { Concert: chain } } } };
});

describe("listConcertsCommand", () => {
  let ctx: any;

  beforeEach(() => {
    ctx = {
      reply: jest.fn(),
      from: { id: 123 },
      msg: {
        from: {
          id: 123, // mock Telegram user ID
        },
      },
    };
  });

  it("replies with a message when there are no upcoming concerts", async () => {
    mockAll.mockResolvedValue([]);

    await listConcertsCommand(ctx);

    expect(ctx.reply).toHaveBeenCalledWith(
      "🎶 No upcoming concerts found. Add one with /add_concert!"
    );
  });

  it("queries upcoming concerts with their owner, ordered by date then time", async () => {
    mockAll.mockResolvedValue([]);

    await listConcertsCommand(ctx);

    expect(mockWhere).toHaveBeenCalledWith(expect.stringMatching(/^concertDate>=/));
    expect(mockInclude).toHaveBeenCalledWith("user");
    expect(mockOrderBy).toHaveBeenCalledWith(["concertDate:asc", "concertTime:asc"]);
  });

  it("lists upcoming concerts", async () => {
    const user = createMockUser();
    const concert = createMockConcert({ userId: user.id });

    mockAll.mockResolvedValue([concert]);

    await listConcertsCommand(ctx);

    expect(ctx.reply.mock.calls[0][0]).toContain("Arctic Monkeys");
    expect(ctx.reply.mock.calls[0][0]).toContain("Altice Arena, Lisbon");
  });

  it("includes Mini App button in reply markup", async () => {
    const user = createMockUser();
    const concert = createMockConcert({ userId: user.id });

    mockAll.mockResolvedValue([concert]);

    await listConcertsCommand(ctx);

    const replyOptions = ctx.reply.mock.calls[0][1];
    expect(replyOptions).toHaveProperty("reply_markup");
    expect(replyOptions.reply_markup.inline_keyboard[0][0]).toMatchObject({
      text: "🎵 Open Mini App",
      web_app: { url: expect.stringContaining("https://") },
    });
  });

  it("includes user name with last name initial", async () => {
    const user = createMockUser({ firstName: "John", lastName: "Doe" });
    const concert = createMockConcert({ userId: user.id, user });

    mockAll.mockResolvedValue([concert]);

    await listConcertsCommand(ctx);

    // MarkdownV2 escapes periods with backslash
    expect(ctx.reply.mock.calls[0][0]).toContain("John D\\.");
  });

  it("includes optional fields when present", async () => {
    const user = createMockUser();
    const concert = createMockConcert({
      userId: user.id,
      url: "https://example.com",
      notes: "VIP section",
      concertTime: new Date("2025-10-15T20:00:00Z"),
    });

    mockAll.mockResolvedValue([concert]);

    await listConcertsCommand(ctx);

    const reply = ctx.reply.mock.calls[0][0];
    // MarkdownV2 escapes dots and other special characters
    expect(reply).toContain("example");
    expect(reply).toContain("VIP section");
  });

  it("handles error gracefully", async () => {
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation();

    mockAll.mockRejectedValue(new Error("DB error"));

    await listConcertsCommand(ctx);

    expect(ctx.reply).toHaveBeenCalledWith("❌ Something went wrong while listing concerts.");
    consoleErrorSpy.mockRestore();
  });
});
