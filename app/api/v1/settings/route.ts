import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { parseJsonObjectRequest } from "@/lib/security/request-body";

const DEFAULT_SETTINGS = {
  cloudPracticeDraftsEnabled: false,
  lowDataModeEnabled: false,
  chatVoice: "jude",
};

function serializeSettings(settings: {
  cloudPracticeDraftsEnabled: boolean;
  lowDataModeEnabled: boolean;
  chatVoice: string;
  updatedAt?: Date | null;
}) {
  return {
    cloudPracticeDraftsEnabled: settings.cloudPracticeDraftsEnabled,
    lowDataModeEnabled: settings.lowDataModeEnabled,
    chatVoice: settings.chatVoice,
    updatedAt: settings.updatedAt?.toISOString() ?? null,
  };
}

export async function GET() {
  const auth = await requireUser();
  if ("errorResponse" in auth) return auth.errorResponse;
  const { dbUser } = auth;

  const settings = await prisma.userSettings.upsert({
    where: { userId: dbUser.id },
    create: {
      userId: dbUser.id,
      ...DEFAULT_SETTINGS,
    },
    update: {},
  });

  return NextResponse.json({ settings: serializeSettings(settings) });
}

export async function PATCH(req: Request) {
  const auth = await requireUser();
  if ("errorResponse" in auth) return auth.errorResponse;
  const { dbUser } = auth;

  const parsedBody = await parseJsonObjectRequest(req);
  if (!parsedBody.ok) return parsedBody.response;
  const body = parsedBody.data;

  const patch: Partial<typeof DEFAULT_SETTINGS> = {};
  const maybeSettings = body as Partial<Record<keyof typeof DEFAULT_SETTINGS, unknown>>;

  if (maybeSettings.cloudPracticeDraftsEnabled !== undefined) {
    if (typeof maybeSettings.cloudPracticeDraftsEnabled !== "boolean") {
      return NextResponse.json(
        { error: "cloudPracticeDraftsEnabled must be a boolean" },
        { status: 400 }
      );
    }
    patch.cloudPracticeDraftsEnabled = maybeSettings.cloudPracticeDraftsEnabled;
  }

  if (maybeSettings.lowDataModeEnabled !== undefined) {
    if (typeof maybeSettings.lowDataModeEnabled !== "boolean") {
      return NextResponse.json(
        { error: "lowDataModeEnabled must be a boolean" },
        { status: 400 }
      );
    }
    patch.lowDataModeEnabled = maybeSettings.lowDataModeEnabled;
  }

  if (maybeSettings.chatVoice !== undefined) {
    if (maybeSettings.chatVoice !== "jude" && maybeSettings.chatVoice !== "idera") {
      return NextResponse.json({ error: "Invalid chat voice" }, { status: 400 });
    }
    patch.chatVoice = maybeSettings.chatVoice;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json(
      { error: "No settings fields provided" },
      { status: 400 }
    );
  }

  const settings = await prisma.userSettings.upsert({
    where: { userId: dbUser.id },
    create: {
      userId: dbUser.id,
      ...DEFAULT_SETTINGS,
      ...patch,
    },
    update: patch,
  });

  return NextResponse.json({
    success: true,
    settings: serializeSettings(settings),
  });
}
