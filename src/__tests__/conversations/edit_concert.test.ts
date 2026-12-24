import { editConcertConversation } from "#/conversations/edit_concert";
import { ask } from "#/utils/helpers";
import { logAction } from "#/utils/logger";

// List: Concert.where(cb).orderBy([...]).all()   Update: Concert.where({ id }).updateFirst(data)
const mockAll = jest.fn();
const mockUpdateFirst = jest.fn();
jest.mock("#/prisma/db", () => {
  const list = { orderBy: () => list, all: () => mockAll() };
  const where = (filter: unknown) =>
    typeof filter === "function"
      ? list
      : { updateFirst: (data: unknown) => mockUpdateFirst(filter, data) };
  return { db: { orm: { public: { Concert: { where } } } } };
});

jest.mock("#/services/artistImageService", () => ({
  updateConcertArtistImage: jest.fn().mockResolvedValue(true),
}));

jest.mock("#/utils/helpers", () => ({
  ask: jest.fn(),
  canEditConcert: jest.requireActual("#/utils/helpers").canEditConcert,
}));

jest.mock("#/utils/logger", () => ({
  logAction: jest.fn(),
}));

describe("editConcertConversation", () => {
  let ctx: any;
  let conversation: any;

  beforeEach(() => {
    jest.clearAllMocks();
    ctx = { reply: jest.fn(), msg: { from: { id: 999 } } };
    conversation = { wait: jest.fn(), waitForCallbackQuery: jest.fn() };
  });

  const mockConcert = () => ({
    id: 1,
    artistName: "Muse",
    venue: "Lisbon",
    concertDate: new Date("2025-10-10"),
    concertTime: new Date("1970-01-01T20:00"),
    url: "https://example.com",
    notes: "Initial note",
    userId: 123,
  });

  it("shows message when user has no concerts", async () => {
    mockAll.mockResolvedValue([]);

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    expect(ctx.reply).toHaveBeenCalledWith("🎵 No upcoming concerts you are allowed to edit.");
  });

  it("edits venue correctly as Admin", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({ message: { text: "1" } });
    conversation.waitForCallbackQuery.mockResolvedValueOnce({
      update: { callback_query: { data: "venue" } },
    });
    (ask as jest.Mock).mockResolvedValueOnce("New Venue");

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "Admin" });

    expect(mockUpdateFirst).toHaveBeenCalledWith({ id: concert.id }, { venue: "New Venue" });
    expect(ctx.reply).toHaveBeenCalledWith("✅ Venue updated successfully!");
    expect(logAction).toHaveBeenCalledWith(
      123,
      expect.stringContaining("Edited concert: Muse at Lisbon")
    );
  });

  it("edits date correctly", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({ message: { text: "1" } });
    conversation.waitForCallbackQuery.mockResolvedValueOnce({
      update: { callback_query: { data: "date" } },
    });
    const newDate = new Date("2025-12-25");
    (ask as jest.Mock).mockResolvedValueOnce(newDate);

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    expect(mockUpdateFirst).toHaveBeenCalledWith({ id: concert.id }, { concertDate: newDate });
    expect(ctx.reply).toHaveBeenCalledWith("✅ Date updated successfully!");
  });

  it("edits time correctly", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({ message: { text: "1" } });
    conversation.waitForCallbackQuery.mockResolvedValueOnce({
      update: { callback_query: { data: "time" } },
    });
    (ask as jest.Mock).mockResolvedValueOnce("21:30");

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    expect(mockUpdateFirst).toHaveBeenCalledWith(
      { id: concert.id },
      { concertTime: new Date("1970-01-01T21:30") }
    );
    expect(ctx.reply).toHaveBeenCalledWith("✅ Time updated successfully!");
  });

  it("skips optional fields when user chooses skip", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({ message: { text: "1" } });
    conversation.waitForCallbackQuery.mockResolvedValueOnce({
      update: { callback_query: { data: "url" } },
    });
    (ask as jest.Mock).mockResolvedValueOnce(null);

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    expect(mockUpdateFirst).not.toHaveBeenCalled();
    expect(ctx.reply).toHaveBeenCalledWith("⏭️ Skipped editing this field.");
  });

  it("prevents User from editing someone else's concert", async () => {
    const concert = { ...mockConcert(), userId: 999 }; // different owner
    mockAll.mockResolvedValue([concert]);

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    // User can't see other users' concerts in the list
    expect(mockUpdateFirst).not.toHaveBeenCalled();
    expect(ctx.reply).toHaveBeenCalledWith("🎵 No upcoming concerts you are allowed to edit.");
  });

  it("handles DB update error gracefully", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({ message: { text: "1" } });
    conversation.waitForCallbackQuery.mockResolvedValueOnce({
      update: { callback_query: { data: "artist" } },
    });
    (ask as jest.Mock).mockResolvedValueOnce("Fail Artist");
    mockUpdateFirst.mockRejectedValueOnce(new Error("DB fail"));

    await expect(
      editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "Admin" })
    ).rejects.toThrow("DB fail");
  });

  it("handles cancel button press during selection", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({
      callbackQuery: { id: "123", data: "cancel_edit" },
    });

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    expect(ctx.reply).toHaveBeenCalledWith("🚫 Edit canceled.");
    expect(mockUpdateFirst).not.toHaveBeenCalled();
  });

  it("handles invalid input (not a message)", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({
      callbackQuery: { data: "some_other_action" },
    });

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    expect(ctx.reply).toHaveBeenCalledWith("❌ Invalid input. Edit canceled.");
    expect(mockUpdateFirst).not.toHaveBeenCalled();
  });

  it("handles invalid number input", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({ message: { text: "999" } });

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    expect(ctx.reply).toHaveBeenCalledWith("❌ Invalid number. Edit canceled.");
    expect(mockUpdateFirst).not.toHaveBeenCalled();
  });

  it("handles non-numeric input", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({ message: { text: "abc" } });

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    expect(ctx.reply).toHaveBeenCalledWith("❌ Invalid number. Edit canceled.");
    expect(mockUpdateFirst).not.toHaveBeenCalled();
  });

  it("handles cancel during field selection", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({ message: { text: "1" } });
    conversation.waitForCallbackQuery.mockResolvedValueOnce({
      update: { callback_query: { data: "cancel" } },
    });

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    expect(ctx.reply).toHaveBeenCalledWith("🚫 Edit canceled.");
    expect(mockUpdateFirst).not.toHaveBeenCalled();
  });

  it("edits artist correctly", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({ message: { text: "1" } });
    conversation.waitForCallbackQuery.mockResolvedValueOnce({
      update: { callback_query: { data: "artist" } },
    });
    (ask as jest.Mock).mockResolvedValueOnce("New Artist");

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    expect(mockUpdateFirst).toHaveBeenCalledWith({ id: concert.id }, { artistName: "New Artist" });
    expect(ctx.reply).toHaveBeenCalledWith("✅ Artist updated successfully!");
  });

  it("edits url correctly", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({ message: { text: "1" } });
    conversation.waitForCallbackQuery.mockResolvedValueOnce({
      update: { callback_query: { data: "url" } },
    });
    (ask as jest.Mock).mockResolvedValueOnce("https://newurl.com");

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    expect(mockUpdateFirst).toHaveBeenCalledWith({ id: concert.id }, { url: "https://newurl.com" });
    expect(ctx.reply).toHaveBeenCalledWith("✅ Url updated successfully!");
  });

  it("edits notes correctly", async () => {
    const concert = mockConcert();
    mockAll.mockResolvedValue([concert]);

    conversation.wait.mockResolvedValueOnce({ message: { text: "1" } });
    conversation.waitForCallbackQuery.mockResolvedValueOnce({
      update: { callback_query: { data: "notes" } },
    });
    (ask as jest.Mock).mockResolvedValueOnce("New notes");

    await editConcertConversation(conversation, ctx, { dbUserId: 123, userRole: "User" });

    expect(mockUpdateFirst).toHaveBeenCalledWith({ id: concert.id }, { notes: "New notes" });
    expect(ctx.reply).toHaveBeenCalledWith("✅ Notes updated successfully!");
  });
});
