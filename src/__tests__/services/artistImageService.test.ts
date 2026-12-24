// Mock Spotify client BEFORE imports
let mockSearchArtist = jest.fn();
jest.mock("#/services/spotify/spotifyClient", () => ({
  SpotifyClient: jest.fn().mockImplementation(() => ({
    searchArtist: (...args: any[]) => mockSearchArtist(...args),
  })),
}));

// Mock Prisma 8 client: Concert.where(...).select(...).orderBy(...).all() / .first() / .updateFirst(data)
const mockWhere = jest.fn();
const mockSelect = jest.fn();
const mockOrderBy = jest.fn();
const mockAll = jest.fn();
const mockFirst = jest.fn();
const mockUpdateFirst = jest.fn();
jest.mock("#/prisma/db", () => {
  // Column proxy: records what the where/orderBy callbacks ask for
  const columns = new Proxy(
    {},
    {
      get: (_target, field) => ({
        gte: (value: unknown) => ({ field, op: "gte", value }),
        asc: () => ({ field, dir: "asc" }),
      }),
    }
  );
  const chain = {
    where: (filter: unknown) => {
      mockWhere(typeof filter === "function" ? filter(columns) : filter);
      return chain;
    },
    select: (...fields: string[]) => {
      mockSelect(...fields);
      return chain;
    },
    orderBy: (order: (c: unknown) => unknown) => {
      mockOrderBy(order(columns));
      return chain;
    },
    all: () => mockAll(),
    first: () => mockFirst(),
    updateFirst: (data: unknown) => mockUpdateFirst(data),
  };
  return { db: { orm: { public: { Concert: chain } } } };
});

// Mock node-cron
jest.mock("node-cron", () => ({
  schedule: jest.fn(),
}));

import {
  fetchArtistImage,
  updateConcertArtistImage,
  syncAllArtistImages,
  scheduleArtistImageSync,
} from "#/services/artistImageService";
import cron from "node-cron";

describe("ArtistImageService - fetchArtistImage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should fetch and return artist image and ID", async () => {
    const mockArtist = {
      id: "spotify_123",
      name: "Arctic Monkeys",
      images: [
        { url: "https://image.url/640.jpg", height: 640, width: 640 },
        { url: "https://image.url/320.jpg", height: 320, width: 320 },
      ],
      popularity: 85,
      genres: ["indie rock"],
      external_urls: { spotify: "https://open.spotify.com/artist/123" },
    };

    mockSearchArtist = jest.fn().mockResolvedValue(mockArtist);
    const result = await fetchArtistImage("Arctic Monkeys");

    expect(result).not.toBeNull();
    expect(result?.imageUrl).toBe("https://image.url/640.jpg");
    expect(result?.spotifyArtistId).toBe("spotify_123");
    expect(mockSearchArtist).toHaveBeenCalledWith("Arctic Monkeys");
  });

  it("should prefer 640px image when available", async () => {
    const mockArtist = {
      id: "spotify_456",
      name: "Test Artist",
      images: [
        { url: "https://image.url/64.jpg", height: 64, width: 64 },
        { url: "https://image.url/320.jpg", height: 320, width: 320 },
        { url: "https://image.url/640.jpg", height: 640, width: 640 },
      ],
      popularity: 70,
      genres: ["pop"],
      external_urls: { spotify: "https://open.spotify.com/artist/456" },
    };

    mockSearchArtist = jest.fn().mockResolvedValue(mockArtist);
    const result = await fetchArtistImage("Test Artist");

    expect(result?.imageUrl).toBe("https://image.url/640.jpg");
  });

  it("should use first image if no 640px available", async () => {
    const mockArtist = {
      id: "spotify_789",
      name: "Indie Artist",
      images: [
        { url: "https://image.url/300.jpg", height: 300, width: 300 },
        { url: "https://image.url/100.jpg", height: 100, width: 100 },
      ],
      popularity: 45,
      genres: ["indie"],
      external_urls: { spotify: "https://open.spotify.com/artist/789" },
    };

    mockSearchArtist = jest.fn().mockResolvedValue(mockArtist);
    const result = await fetchArtistImage("Indie Artist");

    expect(result?.imageUrl).toBe("https://image.url/300.jpg");
  });

  it("should return null if artist not found", async () => {
    mockSearchArtist = jest.fn().mockResolvedValue(null);
    const result = await fetchArtistImage("Unknown Artist");

    expect(result).toBeNull();
  });

  it("should return null if artist has no images", async () => {
    const mockArtist = {
      id: "spotify_noimage",
      name: "No Image Artist",
      images: [],
      popularity: 20,
      genres: [],
      external_urls: { spotify: "https://open.spotify.com/artist/noimage" },
    };

    mockSearchArtist = jest.fn().mockResolvedValue(mockArtist);
    const result = await fetchArtistImage("No Image Artist");

    expect(result).toBeNull();
  });

  it("should return null and log error if Spotify API fails", async () => {
    mockSearchArtist = jest.fn().mockRejectedValue(new Error("API Error"));
    const result = await fetchArtistImage("Error Artist");

    expect(result).toBeNull();
  });
});

describe("ArtistImageService - updateConcertArtistImage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should update concert with fetched artist image", async () => {
    const mockConcert = {
      id: 1,
      artistName: "Radiohead",
      venue: "Test Venue",
      concertDate: new Date(),
      userId: 1,
    };

    const mockArtist = {
      id: "spotify_radiohead",
      name: "Radiohead",
      images: [{ url: "https://image.url/radiohead.jpg", height: 640, width: 640 }],
      popularity: 90,
      genres: ["alternative rock"],
      external_urls: { spotify: "https://open.spotify.com/artist/radio" },
    };

    mockFirst.mockResolvedValue(mockConcert);
    mockSearchArtist = jest.fn().mockResolvedValue(mockArtist);
    mockUpdateFirst.mockResolvedValue({
      ...mockConcert,
      artistImageUrl: "https://image.url/radiohead.jpg",
      spotifyArtistId: "spotify_radiohead",
    });

    const result = await updateConcertArtistImage(1);

    expect(result).toBe(true);
    expect(mockWhere).toHaveBeenNthCalledWith(1, { id: 1 });
    expect(mockSelect).toHaveBeenCalledWith("id", "artistName");
    expect(mockWhere).toHaveBeenNthCalledWith(2, { id: 1 });
    expect(mockUpdateFirst).toHaveBeenCalledWith({
      artistImageUrl: "https://image.url/radiohead.jpg",
      spotifyArtistId: "spotify_radiohead",
    });
  });

  it("should update concert with null if artist not found", async () => {
    const mockConcert = {
      id: 2,
      artistName: "Unknown Band",
      venue: "Test Venue",
      concertDate: new Date(),
      userId: 1,
    };

    mockFirst.mockResolvedValue(mockConcert);
    mockSearchArtist = jest.fn().mockResolvedValue(null);
    mockUpdateFirst.mockResolvedValue({
      ...mockConcert,
      artistImageUrl: null,
      spotifyArtistId: null,
    });

    const result = await updateConcertArtistImage(2);

    expect(result).toBe(true);
    expect(mockWhere).toHaveBeenLastCalledWith({ id: 2 });
    expect(mockUpdateFirst).toHaveBeenCalledWith({
      artistImageUrl: null,
      spotifyArtistId: null,
    });
  });

  it("should return false if concert not found", async () => {
    mockFirst.mockResolvedValue(null);

    const result = await updateConcertArtistImage(999);

    expect(result).toBe(false);
    expect(mockUpdateFirst).not.toHaveBeenCalled();
  });

  it("should return false and log error if update fails", async () => {
    const mockConcert = {
      id: 3,
      artistName: "Test Artist",
      venue: "Test Venue",
      concertDate: new Date(),
      userId: 1,
    };

    mockFirst.mockResolvedValue(mockConcert);
    mockSearchArtist = jest.fn().mockResolvedValue(null);
    mockUpdateFirst.mockRejectedValue(new Error("DB Error"));

    const result = await updateConcertArtistImage(3);

    expect(result).toBe(false);
  });
});

describe("ArtistImageService - syncAllArtistImages", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should sync all concerts without images", async () => {
    const mockConcerts = [
      {
        id: 1,
        artistName: "Artist 1",
        artistImageUrl: null,
        spotifyArtistId: null,
      },
      {
        id: 2,
        artistName: "Artist 2",
        artistImageUrl: null,
        spotifyArtistId: null,
      },
      {
        id: 3,
        artistName: "Artist 3",
        artistImageUrl: "https://existing.url",
        spotifyArtistId: "existing_id",
      },
    ];

    const mockArtist1 = {
      id: "spotify_1",
      name: "Artist 1",
      images: [{ url: "https://image1.url", height: 640, width: 640 }],
      popularity: 80,
      genres: ["rock"],
      external_urls: { spotify: "https://spotify.com/1" },
    };

    const mockArtist2 = {
      id: "spotify_2",
      name: "Artist 2",
      images: [{ url: "https://image2.url", height: 640, width: 640 }],
      popularity: 70,
      genres: ["pop"],
      external_urls: { spotify: "https://spotify.com/2" },
    };

    mockAll.mockResolvedValue(mockConcerts);
    mockSearchArtist = jest
      .fn()
      .mockResolvedValueOnce(mockArtist1)
      .mockResolvedValueOnce(mockArtist2);
    mockUpdateFirst.mockResolvedValue({});

    const result = await syncAllArtistImages();

    expect(mockWhere).toHaveBeenCalledWith({
      field: "concertDate",
      op: "gte",
      value: expect.any(Date),
    });
    expect(mockSelect).toHaveBeenCalledWith(
      "id",
      "artistName",
      "artistImageUrl",
      "spotifyArtistId"
    );
    expect(mockOrderBy).toHaveBeenCalledWith({ field: "id", dir: "asc" });
    expect(result.success).toBe(2);
    expect(result.failed).toBe(0);
    expect(result.skipped).toBe(1);
    expect(result.errors).toHaveLength(0);
    expect(mockUpdateFirst).toHaveBeenCalledTimes(2);
    expect(mockWhere).toHaveBeenCalledWith({ id: 1 });
    expect(mockWhere).toHaveBeenCalledWith({ id: 2 });
    expect(mockWhere).not.toHaveBeenCalledWith({ id: 3 });
  });

  it("should handle mix of success, failure, and skip", async () => {
    const mockConcerts = [
      { id: 1, artistName: "Success Artist", artistImageUrl: null, spotifyArtistId: null },
      { id: 2, artistName: "Fail Artist", artistImageUrl: null, spotifyArtistId: null },
      { id: 3, artistName: "Skip Artist", artistImageUrl: "url", spotifyArtistId: "id" },
    ];

    const mockArtist = {
      id: "spotify_success",
      name: "Success Artist",
      images: [{ url: "https://success.url", height: 640, width: 640 }],
      popularity: 75,
      genres: ["indie"],
      external_urls: { spotify: "https://spotify.com/success" },
    };

    mockAll.mockResolvedValue(mockConcerts);
    mockSearchArtist = jest.fn().mockResolvedValueOnce(mockArtist).mockResolvedValueOnce(null); // Second artist not found, but still succeeds
    mockUpdateFirst
      .mockResolvedValueOnce({}) // First update succeeds
      .mockRejectedValueOnce(new Error("DB Error")); // Second update fails

    const result = await syncAllArtistImages();

    expect(result.success).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("Fail Artist");
  });

  it("should return zero counts if no concerts exist", async () => {
    mockAll.mockResolvedValue([]);

    const result = await syncAllArtistImages();

    expect(result.success).toBe(0);
    expect(result.failed).toBe(0);
    expect(result.skipped).toBe(0);
    expect(result.errors).toHaveLength(0);
  });
});

describe("ArtistImageService - scheduleArtistImageSync", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should schedule cron job for Sunday 3 AM", () => {
    scheduleArtistImageSync();

    expect(cron.schedule).toHaveBeenCalledTimes(1);
    expect(cron.schedule).toHaveBeenCalledWith("0 3 * * 0", expect.any(Function), {
      timezone: "Europe/Lisbon",
    });
  });
});
