import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/prisma", () => ({ prisma: { userSettings: { upsert: mocks.upsert } } }));

import { GET, PATCH } from "./route";

const settings = {
  cloudPracticeDraftsEnabled: false,
  lowDataModeEnabled: true,
  updatedAt: new Date("2026-12-12T12:00:00Z"),
};

function patchVoice(chatVoice: string) {
  return PATCH(new Request("https://example.test/api/v1/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chatVoice }),
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireUser.mockResolvedValue({ dbUser: { id: "learner-1" } });
});

describe("saved read-aloud voice settings", () => {
  it.each([
    ["jude", "en-GB"],
    ["idera", "en-US"],
  ])("maps the saved %s preference to %s without changing other settings", async (previous, voice) => {
    mocks.upsert.mockResolvedValue({ ...settings, chatVoice: previous });

    const response = await GET();

    expect(response?.status).toBe(200);
    expect(await response?.json()).toEqual({
      settings: {
        ...settings,
        chatVoice: voice,
        updatedAt: settings.updatedAt.toISOString(),
      },
    });
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "learner-1" },
      create: expect.objectContaining({ chatVoice: "en-GB" }),
      update: {},
    }));
  });

  it.each([
    ["idera", "en-US"],
    ["en-GB", "en-GB"],
  ])("stores the current voice ID for a %s submission", async (submitted, voice) => {
    mocks.upsert.mockResolvedValue({ ...settings, chatVoice: voice });

    const response = await patchVoice(submitted);

    expect(response?.status).toBe(200);
    expect(await response?.json()).toMatchObject({ success: true, settings: { chatVoice: voice } });
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "learner-1" },
      update: { chatVoice: voice },
    }));
  });

  it("rejects unknown voices before writing to the database", async () => {
    expect((await patchVoice("invented-voice"))?.status).toBe(400);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("keeps voice preferences restricted to the signed-in account", async () => {
    mocks.requireUser.mockResolvedValue({ errorResponse: NextResponse.json({}, { status: 401 }) });
    expect((await GET())?.status).toBe(401);
    expect((await patchVoice("en-GB"))?.status).toBe(401);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
