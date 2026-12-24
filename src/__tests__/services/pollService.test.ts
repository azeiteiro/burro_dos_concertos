import { linkPollToConcert, savePollResponse, getPollResponses } from "#/services/pollService";
import { ResponseType } from "@prisma/client";

// Mock Prisma 8 client
const mockConcertWhere = jest.fn();
const mockConcertSelect = jest.fn();
const mockConcertFirst = jest.fn();
const mockConcertUpdateFirst = jest.fn();
const mockResponseWhere = jest.fn();
const mockResponseInclude = jest.fn();
const mockResponseAll = jest.fn();
const mockResponseUpsert = jest.fn();
jest.mock("#/prisma/db", () => {
  const concert = {
    where: (filter: unknown) => {
      mockConcertWhere(filter);
      return concert;
    },
    select: (...fields: string[]) => {
      mockConcertSelect(...fields);
      return concert;
    },
    first: () => mockConcertFirst(),
    updateFirst: (data: unknown) => mockConcertUpdateFirst(data),
  };
  // include("user", refine): records the relation name and the fields the refinement selects
  const userRefinement = {
    select: (...fields: string[]) => fields,
  };
  const response = {
    where: (filter: unknown) => {
      mockResponseWhere(filter);
      return response;
    },
    include: (relation: string, refine: (u: typeof userRefinement) => unknown) => {
      mockResponseInclude(relation, refine(userRefinement));
      return response;
    },
    all: () => mockResponseAll(),
    upsert: (input: unknown) => mockResponseUpsert(input),
  };
  return { db: { orm: { public: { Concert: concert, ConcertResponse: response } } } };
});

describe("pollService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("linkPollToConcert", () => {
    it("should link poll to concert successfully", async () => {
      mockConcertUpdateFirst.mockResolvedValue({});

      await linkPollToConcert(1, "poll123", 456);

      expect(mockConcertWhere).toHaveBeenCalledWith({ id: 1 });
      expect(mockConcertUpdateFirst).toHaveBeenCalledWith({
        pollId: "poll123",
        pollMessageId: BigInt(456),
      });
    });

    it("should throw error if update fails", async () => {
      mockConcertUpdateFirst.mockRejectedValue(new Error("DB error"));

      await expect(linkPollToConcert(1, "poll123", 456)).rejects.toThrow("DB error");
    });
  });

  describe("savePollResponse", () => {
    it("should save poll response for going option", async () => {
      mockConcertFirst.mockResolvedValue({
        id: 1,
        pollId: "poll123",
      });
      mockResponseUpsert.mockResolvedValue({});

      await savePollResponse("poll123", 10, 0);

      expect(mockConcertWhere).toHaveBeenCalledWith({ pollId: "poll123" });
      expect(mockResponseUpsert).toHaveBeenCalledWith({
        create: {
          concertId: 1,
          userId: 10,
          responseType: ResponseType.going,
        },
        update: {
          responseType: ResponseType.going,
          updatedAt: expect.any(Date),
        },
        conflictOn: ["concertId", "userId"],
      });
    });

    it("should save poll response for interested option", async () => {
      mockConcertFirst.mockResolvedValue({
        id: 1,
        pollId: "poll123",
      });
      mockResponseUpsert.mockResolvedValue({});

      await savePollResponse("poll123", 10, 1);

      expect(mockResponseUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            responseType: ResponseType.interested,
          }),
          create: expect.objectContaining({
            responseType: ResponseType.interested,
          }),
        })
      );
    });

    it("should save poll response for not going option", async () => {
      mockConcertFirst.mockResolvedValue({
        id: 1,
        pollId: "poll123",
      });
      mockResponseUpsert.mockResolvedValue({});

      await savePollResponse("poll123", 10, 2);

      expect(mockResponseUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            responseType: ResponseType.not_going,
          }),
          create: expect.objectContaining({
            responseType: ResponseType.not_going,
          }),
        })
      );
    });

    it("should return early if concert not found", async () => {
      mockConcertFirst.mockResolvedValue(null);

      await savePollResponse("poll123", 10, 0);

      expect(mockResponseUpsert).not.toHaveBeenCalled();
    });

    it("should return early if invalid option ID", async () => {
      mockConcertFirst.mockResolvedValue({
        id: 1,
        pollId: "poll123",
      });

      await savePollResponse("poll123", 10, 999);

      expect(mockResponseUpsert).not.toHaveBeenCalled();
    });
  });

  describe("getPollResponses", () => {
    it("should retrieve and group poll responses", async () => {
      const mockResponses = [
        {
          id: 1,
          concertId: 1,
          userId: 10,
          responseType: ResponseType.going,
          user: { telegramId: BigInt(123), username: "user1", firstName: "John" },
        },
        {
          id: 2,
          concertId: 1,
          userId: 11,
          responseType: ResponseType.interested,
          user: { telegramId: BigInt(456), username: "user2", firstName: "Jane" },
        },
        {
          id: 3,
          concertId: 1,
          userId: 12,
          responseType: ResponseType.going,
          user: { telegramId: BigInt(789), username: "user3", firstName: "Bob" },
        },
      ];

      mockResponseAll.mockResolvedValue(mockResponses);

      const result = await getPollResponses(1);

      expect(mockResponseWhere).toHaveBeenCalledWith({ concertId: 1 });
      expect(mockResponseInclude).toHaveBeenCalledWith("user", [
        "telegramId",
        "username",
        "firstName",
        "lastName",
        "profilePhotoUrl",
      ]);

      expect(result.going).toHaveLength(2);
      expect(result.interested).toHaveLength(1);
      expect(result.not_going).toHaveLength(0);
    });

    it("should handle empty responses", async () => {
      mockResponseAll.mockResolvedValue([]);

      const result = await getPollResponses(1);

      expect(result.going).toHaveLength(0);
      expect(result.interested).toHaveLength(0);
      expect(result.not_going).toHaveLength(0);
    });
  });
});
