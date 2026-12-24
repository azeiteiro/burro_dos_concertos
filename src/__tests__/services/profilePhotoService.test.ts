import { Bot, GrammyError } from "grammy";
import {
  fetchAllUserProfilePhotos,
  scheduleProfilePhotoSync,
  syncUserProfilePhoto,
} from "#/services/profilePhotoService";
import cron from "node-cron";
import { getR2Storage } from "#/services/r2Storage";
import got from "got";

// Mock Grammy Bot API
jest.mock("grammy", () => {
  class MockGrammyError extends Error {
    description: string;
    constructor(description: string) {
      super(description);
      this.description = description;
      this.name = "GrammyError";
    }
  }
  return {
    Bot: jest.fn(),
    GrammyError: MockGrammyError,
  };
});

// Mock Prisma 8 client: User.orderBy(...).all() and User.where({ id }).updateFirst(data)
const mockAll = jest.fn();
const mockUpdateFirst = jest.fn();
const mockWhere = jest.fn();
jest.mock("#/prisma/db", () => ({
  db: {
    orm: {
      public: {
        User: {
          orderBy: () => ({ all: () => mockAll() }),
          where: (filter: unknown) => {
            mockWhere(filter);
            return { updateFirst: mockUpdateFirst };
          },
        },
      },
    },
  },
}));

// Mock node-cron
jest.mock("node-cron", () => ({
  schedule: jest.fn(),
}));

// Mock R2 storage service
jest.mock("#/services/r2Storage", () => ({
  getR2Storage: jest.fn(() => ({
    uploadImage: jest.fn(),
  })),
}));

// Mock got for downloading images
jest.mock("got", () => jest.fn());

describe("ProfilePhotoService", () => {
  let mockBot: jest.Mocked<Bot>;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.BOT_TOKEN = "test_bot_token_123";
    mockBot = {
      api: {
        getUserProfilePhotos: jest.fn(),
        getFile: jest.fn(),
      },
      token: "test_bot_token_123",
    } as any;
  });

  describe("syncUserProfilePhoto", () => {
    const user = {
      id: 7,
      telegramId: BigInt(555),
      profilePhotoFileId: null,
      profilePhotoUrl: null,
    } as any;

    it("stores the R2 url (never the Telegram url containing the bot token)", async () => {
      const r2Url = "https://test-bucket.example.com/profile-photos/7.jpg";
      mockBot.api.getUserProfilePhotos.mockResolvedValue({
        photos: [[{ file_id: "small_7" }]],
      } as any);
      mockBot.api.getFile.mockResolvedValue({ file_path: "photos/7.jpg" } as any);
      (got as unknown as jest.Mock).mockResolvedValue({ body: Buffer.from("img") });
      (getR2Storage as jest.Mock).mockReturnValue({
        uploadImage: jest.fn().mockResolvedValue(r2Url),
      });
      mockUpdateFirst.mockResolvedValue({});

      await syncUserProfilePhoto(mockBot.api as any, user);

      expect(mockWhere).toHaveBeenCalledWith({ id: 7 });
      expect(mockUpdateFirst).toHaveBeenCalledWith({
        profilePhotoUrl: r2Url,
        profilePhotoFileId: "small_7",
      });
    });

    it("leaves the DB untouched on transient errors", async () => {
      mockBot.api.getUserProfilePhotos.mockRejectedValue(new Error("network"));

      await syncUserProfilePhoto(mockBot.api as any, user);

      expect(mockUpdateFirst).not.toHaveBeenCalled();
    });
  });

  describe("fetchAllUserProfilePhotos", () => {
    it("fetches and updates profile photo for user with photo", async () => {
      const mockUsers = [
        {
          id: 1,
          telegramId: BigInt(123456789),
          firstName: "John",
          username: "john_doe",
          profilePhotoFileId: null,
          profilePhotoUrl: null,
        },
      ];

      const mockPhotos = {
        total_count: 1,
        photos: [
          [
            { file_id: "small_123", width: 160, height: 160 },
            { file_id: "medium_123", width: 320, height: 320 },
          ],
        ],
      };

      const mockFile = {
        file_id: "small_123",
        file_unique_id: "unique_123",
        file_path: "photos/file_123.jpg",
      };

      const mockImageBuffer = Buffer.from("fake-image-data");
      const mockR2Url = "https://test-bucket.example.com/profile-photos/1.jpg";

      mockAll.mockResolvedValue(mockUsers);
      mockBot.api.getUserProfilePhotos.mockResolvedValue(mockPhotos as any);
      mockBot.api.getFile.mockResolvedValue(mockFile as any);
      (got as unknown as jest.Mock).mockResolvedValue({ body: mockImageBuffer });
      (getR2Storage as jest.Mock).mockReturnValue({
        uploadImage: jest.fn().mockResolvedValue(mockR2Url),
      });
      mockUpdateFirst.mockResolvedValue({});

      const result = await fetchAllUserProfilePhotos(mockBot);

      expect(result.success).toBe(1);
      expect(result.failed).toBe(0);
      expect(result.errors).toHaveLength(0);

      expect(mockBot.api.getUserProfilePhotos).toHaveBeenCalledWith(123456789, {
        limit: 1,
      });
      expect(mockBot.api.getFile).toHaveBeenCalledWith("small_123");
      expect(got).toHaveBeenCalledWith(
        "https://api.telegram.org/file/bottest_bot_token_123/photos/file_123.jpg",
        expect.any(Object)
      );

      const r2Storage = getR2Storage();
      expect(r2Storage.uploadImage).toHaveBeenCalledWith(
        "profile-photos/1.jpg",
        mockImageBuffer,
        "image/jpeg"
      );

      expect(mockWhere).toHaveBeenCalledWith({ id: 1 });
      expect(mockUpdateFirst).toHaveBeenCalledWith({
        profilePhotoUrl: mockR2Url,
        profilePhotoFileId: "small_123",
      });
    });

    it("handles users with no profile photos", async () => {
      const mockUsers = [
        {
          id: 2,
          telegramId: BigInt(987654321),
          firstName: "Jane",
          username: "jane_doe",
          profilePhotoFileId: null,
          profilePhotoUrl: null,
        },
      ];

      const mockPhotos = {
        total_count: 0,
        photos: [],
      };

      mockAll.mockResolvedValue(mockUsers);
      mockBot.api.getUserProfilePhotos.mockResolvedValue(mockPhotos as any);
      mockUpdateFirst.mockResolvedValue({});

      const result = await fetchAllUserProfilePhotos(mockBot);

      expect(result.success).toBe(1);
      expect(result.failed).toBe(0);
      expect(mockWhere).toHaveBeenCalledWith({ id: 2 });
      expect(mockUpdateFirst).toHaveBeenCalledWith({
        profilePhotoUrl: null,
        profilePhotoFileId: null,
      });
    });

    it("handles Telegram API errors gracefully", async () => {
      const mockUsers = [
        {
          id: 3,
          telegramId: BigInt(111222333),
          firstName: "Bob",
          username: "bob_user",
          profilePhotoFileId: null,
          profilePhotoUrl: null,
        },
      ];

      mockAll.mockResolvedValue(mockUsers);
      mockBot.api.getUserProfilePhotos.mockRejectedValue(
        new GrammyError("Forbidden: bot was blocked by the user")
      );
      mockUpdateFirst.mockResolvedValue({});

      const result = await fetchAllUserProfilePhotos(mockBot);

      expect(result.success).toBe(1); // Update still succeeds with null
      expect(result.failed).toBe(0);
      expect(mockWhere).toHaveBeenCalledWith({ id: 3 });
      expect(mockUpdateFirst).toHaveBeenCalledWith({
        profilePhotoUrl: null,
        profilePhotoFileId: null,
      });
    });

    it("skips upload when file_id unchanged", async () => {
      const existingR2Url = "https://test-bucket.example.com/profile-photos/4.jpg";

      const mockUsers = [
        {
          id: 4,
          telegramId: BigInt(444555666),
          firstName: "Alice",
          username: "alice",
          profilePhotoFileId: "small_123",
          profilePhotoUrl: existingR2Url,
        },
      ];

      const mockPhotos = {
        total_count: 1,
        photos: [[{ file_id: "small_123", width: 160, height: 160 }]],
      };

      mockAll.mockResolvedValue(mockUsers);
      mockBot.api.getUserProfilePhotos.mockResolvedValue(mockPhotos as any);
      mockUpdateFirst.mockResolvedValue({});

      const result = await fetchAllUserProfilePhotos(mockBot);

      expect(result.success).toBe(1);
      expect(result.failed).toBe(0);

      // Should NOT call getFile or got (no download)
      expect(mockBot.api.getFile).not.toHaveBeenCalled();
      expect(got).not.toHaveBeenCalled();

      // Should still update with existing values
      expect(mockWhere).toHaveBeenCalledWith({ id: 4 });
      expect(mockUpdateFirst).toHaveBeenCalledWith({
        profilePhotoUrl: existingR2Url,
        profilePhotoFileId: "small_123",
      });
    });

    it("continues processing after individual failures", async () => {
      const mockR2Url = "https://test-bucket.example.com/profile-photos/1.jpg";

      const mockUsers = [
        {
          id: 1,
          telegramId: BigInt(111),
          firstName: "User1",
          profilePhotoFileId: null,
          profilePhotoUrl: null,
        },
        {
          id: 2,
          telegramId: BigInt(222),
          firstName: "User2",
          profilePhotoFileId: null,
          profilePhotoUrl: null,
        },
        {
          id: 3,
          telegramId: BigInt(333),
          firstName: "User3",
          profilePhotoFileId: null,
          profilePhotoUrl: null,
        },
      ];

      const mockPhotos = {
        total_count: 1,
        photos: [[{ file_id: "photo_123", width: 160, height: 160 }]],
      };

      const mockFile = {
        file_id: "photo_123",
        file_path: "photos/file.jpg",
      };

      const mockImageBuffer = Buffer.from("fake-image");

      mockAll.mockResolvedValue(mockUsers);

      // User 1: success
      mockBot.api.getUserProfilePhotos
        .mockResolvedValueOnce(mockPhotos as any)
        // User 2: no photos
        .mockResolvedValueOnce({ total_count: 0, photos: [] } as any)
        // User 3: success
        .mockResolvedValueOnce(mockPhotos as any);

      mockBot.api.getFile.mockResolvedValue(mockFile as any);
      (got as unknown as jest.Mock).mockResolvedValue({ body: mockImageBuffer });
      (getR2Storage as jest.Mock).mockReturnValue({
        uploadImage: jest.fn().mockResolvedValue(mockR2Url),
      });
      mockUpdateFirst.mockResolvedValue({});

      const result = await fetchAllUserProfilePhotos(mockBot);

      expect(result.success).toBe(3);
      expect(result.failed).toBe(0);
      expect(mockUpdateFirst).toHaveBeenCalledTimes(3);
      expect(mockWhere.mock.calls.map(([filter]) => filter)).toEqual([
        { id: 1 },
        { id: 2 },
        { id: 3 },
      ]);
    });
  });

  describe("scheduleProfilePhotoSync", () => {
    it("schedules cron job for Sunday 3 AM", () => {
      scheduleProfilePhotoSync(mockBot);

      expect(cron.schedule).toHaveBeenCalledWith("0 3 * * 0", expect.any(Function), {
        timezone: "Europe/Lisbon",
      });
    });
  });
});
