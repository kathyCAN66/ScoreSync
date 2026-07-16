/**
 * Mock data for ScoreSync API.
 * All data is in-memory and resets on server restart.
 * Replace with real DB queries (Supabase or Drizzle) when ready.
 */

// ── Types ──────────────────────────────────────────────────────────────────

export type UserRole = "director" | "musician";

export interface User {
  id: string;
  email: string;
  password: string; // plain-text for demo only
  name: string;
  role: UserRole;
  avatarUrl: string | null;
}

export interface EnsembleMember {
  id: string;
  ensembleId: string;
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  instrument: string | null;
  avatarUrl: string | null;
  joinedAt: string;
}

export interface Ensemble {
  id: string;
  name: string;
  description: string;
  coverColor: string | null;
  directorId: string;
  createdAt: string;
}

export interface Concert {
  id: string;
  ensembleId: string;
  title: string;
  date: string | null;
  venue: string | null;
  description: string | null;
  createdAt: string;
}

export interface Piece {
  id: string;
  concertId: string;
  title: string;
  composer: string | null;
  arranger: string | null;
  instrument: string | null;
  notes: string | null;
  pageCount: number;
  createdAt: string;
}

export interface Annotation {
  id: string;
  pieceId: string;
  pageNumber: number;
  x: number;
  y: number;
  type: "note" | "highlight" | "fingering" | "dynamic" | "rehearsal_mark";
  content: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl: string | null;
  color: string | null;
  createdAt: string;
}

export interface PieceVersion {
  id: string;
  pieceId: string;
  versionNumber: number;
  label: string;
  changelog: string | null;
  uploadedBy: string;
  uploadedAt: string;
  pageCount: number;
  isCurrent: boolean;
}

// ── Seed Data ──────────────────────────────────────────────────────────────

export const users: User[] = [
  {
    id: "u1",
    email: "director@scoresync.app",
    password: "demo",
    name: "Sarah Chen",
    role: "director",
    avatarUrl: null,
  },
  {
    id: "u2",
    email: "musician@scoresync.app",
    password: "demo",
    name: "Marcus Webb",
    role: "musician",
    avatarUrl: null,
  },
  {
    id: "u3",
    email: "alice@scoresync.app",
    password: "demo",
    name: "Alice Fontaine",
    role: "musician",
    avatarUrl: null,
  },
  {
    id: "u4",
    email: "james@scoresync.app",
    password: "demo",
    name: "James Okoro",
    role: "musician",
    avatarUrl: null,
  },
];

export const ensembles: Ensemble[] = [
  {
    id: "e1",
    name: "Westfield Symphony Orchestra",
    description: "A full symphony orchestra serving the greater Westfield area, performing four mainstage concerts per season.",
    coverColor: "#1a3a5c",
    directorId: "u1",
    createdAt: "2024-09-01T09:00:00Z",
  },
  {
    id: "e2",
    name: "City Jazz Collective",
    description: "A professional jazz ensemble performing classic and contemporary repertoire at venues throughout the city.",
    coverColor: "#5c1a2a",
    directorId: "u1",
    createdAt: "2024-09-15T09:00:00Z",
  },
  {
    id: "e3",
    name: "Chamber Winds Quintet",
    description: "An intimate wind quintet focused on baroque and classical chamber repertoire.",
    coverColor: "#1a5c3a",
    directorId: "u1",
    createdAt: "2024-10-01T09:00:00Z",
  },
];

export const members: EnsembleMember[] = [
  // Westfield Symphony
  { id: "m1", ensembleId: "e1", userId: "u1", name: "Sarah Chen", email: "director@scoresync.app", role: "director", instrument: null, avatarUrl: null, joinedAt: "2024-09-01T09:00:00Z" },
  { id: "m2", ensembleId: "e1", userId: "u2", name: "Marcus Webb", email: "musician@scoresync.app", role: "musician", instrument: "Violin", avatarUrl: null, joinedAt: "2024-09-02T09:00:00Z" },
  { id: "m3", ensembleId: "e1", userId: "u3", name: "Alice Fontaine", email: "alice@scoresync.app", role: "musician", instrument: "Cello", avatarUrl: null, joinedAt: "2024-09-03T09:00:00Z" },
  { id: "m4", ensembleId: "e1", userId: "u4", name: "James Okoro", email: "james@scoresync.app", role: "musician", instrument: "Oboe", avatarUrl: null, joinedAt: "2024-09-04T09:00:00Z" },
  // Jazz Collective
  { id: "m5", ensembleId: "e2", userId: "u1", name: "Sarah Chen", email: "director@scoresync.app", role: "director", instrument: null, avatarUrl: null, joinedAt: "2024-09-15T09:00:00Z" },
  { id: "m6", ensembleId: "e2", userId: "u2", name: "Marcus Webb", email: "musician@scoresync.app", role: "musician", instrument: "Tenor Saxophone", avatarUrl: null, joinedAt: "2024-09-16T09:00:00Z" },
  // Chamber Winds
  { id: "m7", ensembleId: "e3", userId: "u1", name: "Sarah Chen", email: "director@scoresync.app", role: "director", instrument: null, avatarUrl: null, joinedAt: "2024-10-01T09:00:00Z" },
  { id: "m8", ensembleId: "e3", userId: "u4", name: "James Okoro", email: "james@scoresync.app", role: "musician", instrument: "Oboe", avatarUrl: null, joinedAt: "2024-10-02T09:00:00Z" },
];

export const concerts: Concert[] = [
  // Westfield Symphony concerts
  {
    id: "c1",
    ensembleId: "e1",
    title: "Opening Night Gala",
    date: "2025-10-18",
    venue: "Westfield Performing Arts Center",
    description: "Our season opener features masterworks from the Romantic era.",
    createdAt: "2025-01-10T09:00:00Z",
  },
  {
    id: "c2",
    ensembleId: "e1",
    title: "Winter Classics",
    date: "2025-12-14",
    venue: "Westfield Performing Arts Center",
    description: "A beloved holiday tradition featuring seasonal favorites and audience sing-along.",
    createdAt: "2025-02-01T09:00:00Z",
  },
  {
    id: "c3",
    ensembleId: "e1",
    title: "Baroque & Beyond",
    date: "2026-02-22",
    venue: "St. Augustine Cathedral",
    description: "An evening of Baroque and early Classical masterworks in an intimate acoustic setting.",
    createdAt: "2025-03-01T09:00:00Z",
  },
  // Jazz Collective concerts
  {
    id: "c4",
    ensembleId: "e2",
    title: "Miles & More",
    date: "2025-11-07",
    venue: "The Blue Note Club",
    description: "A tribute to the innovations of Miles Davis and the cool jazz era.",
    createdAt: "2025-01-20T09:00:00Z",
  },
  {
    id: "c5",
    ensembleId: "e2",
    title: "Standard Time",
    date: "2026-01-17",
    venue: "The Blue Note Club",
    description: "An exploration of the Great American Songbook with original arrangements.",
    createdAt: "2025-02-15T09:00:00Z",
  },
  // Chamber Winds concerts
  {
    id: "c6",
    ensembleId: "e3",
    title: "Autumn Chamber Series I",
    date: "2025-10-25",
    venue: "Westfield Library Hall",
    description: "Opening the chamber series with Mozart and Barber.",
    createdAt: "2025-03-10T09:00:00Z",
  },
];

export const pieces: Piece[] = [
  // Opening Night Gala (c1)
  {
    id: "p1",
    concertId: "c1",
    title: "Symphony No. 5 in C minor",
    composer: "Ludwig van Beethoven",
    arranger: null,
    instrument: "Full Orchestra",
    notes: "Rehearsal starts at the 4th movement. Pay close attention to the dynamic markings in mm. 1-50.",
    pageCount: 6,
    createdAt: "2025-01-15T09:00:00Z",
  },
  {
    id: "p2",
    concertId: "c1",
    title: "Piano Concerto No. 1 in B-flat minor",
    composer: "Pyotr Ilyich Tchaikovsky",
    arranger: null,
    instrument: "Piano and Orchestra",
    notes: "Coordinate with soloist on tempi during the cadenza.",
    pageCount: 8,
    createdAt: "2025-01-16T09:00:00Z",
  },
  {
    id: "p3",
    concertId: "c1",
    title: "The Sorcerer's Apprentice",
    composer: "Paul Dukas",
    arranger: null,
    instrument: "Full Orchestra",
    notes: "Percussion section — please review the broom sequence carefully.",
    pageCount: 5,
    createdAt: "2025-01-17T09:00:00Z",
  },
  // Winter Classics (c2)
  {
    id: "p4",
    concertId: "c2",
    title: "Nutcracker Suite, Op. 71a",
    composer: "Pyotr Ilyich Tchaikovsky",
    arranger: null,
    instrument: "Full Orchestra",
    notes: null,
    pageCount: 7,
    createdAt: "2025-02-05T09:00:00Z",
  },
  {
    id: "p5",
    concertId: "c2",
    title: "Sleigh Ride",
    composer: "Leroy Anderson",
    arranger: null,
    instrument: "Full Orchestra",
    notes: null,
    pageCount: 4,
    createdAt: "2025-02-06T09:00:00Z",
  },
  // Baroque & Beyond (c3)
  {
    id: "p6",
    concertId: "c3",
    title: "Brandenburgisches Konzert Nr. 3",
    composer: "Johann Sebastian Bach",
    arranger: null,
    instrument: "Strings and Continuo",
    notes: "Use baroque bowing style throughout.",
    pageCount: 5,
    createdAt: "2025-03-05T09:00:00Z",
  },
  // Miles & More (c4)
  {
    id: "p7",
    concertId: "c4",
    title: "So What",
    composer: "Miles Davis",
    arranger: "Sarah Chen",
    instrument: "Jazz Ensemble",
    notes: "Modal improvisation — D Dorian for 16 bars, Eb Dorian for 8.",
    pageCount: 2,
    createdAt: "2025-01-22T09:00:00Z",
  },
  {
    id: "p8",
    concertId: "c4",
    title: "Kind of Blue Medley",
    composer: "Miles Davis",
    arranger: "Marcus Webb",
    instrument: "Jazz Ensemble",
    notes: "Includes 'Freddie Freeloader', 'Blue in Green', and 'All Blues'.",
    pageCount: 3,
    createdAt: "2025-01-23T09:00:00Z",
  },
  // Autumn Chamber I (c6)
  {
    id: "p9",
    concertId: "c6",
    title: "Quintet for Winds, K. 452",
    composer: "Wolfgang Amadeus Mozart",
    arranger: null,
    instrument: "Wind Quintet",
    notes: null,
    pageCount: 6,
    createdAt: "2025-03-12T09:00:00Z",
  },
];

export const annotations: Annotation[] = [
  {
    id: "a1",
    pieceId: "p1",
    pageNumber: 1,
    x: 0.24,
    y: 0.35,
    type: "dynamic",
    content: "Stronger sforzando here — really punch it",
    authorId: "u1",
    authorName: "Sarah Chen",
    authorAvatarUrl: null,
    color: "#e53e3e",
    createdAt: "2025-04-01T10:00:00Z",
  },
  {
    id: "a2",
    pieceId: "p1",
    pageNumber: 1,
    x: 0.55,
    y: 0.62,
    type: "rehearsal_mark",
    content: "Start here for Tuesday rehearsal",
    authorId: "u1",
    authorName: "Sarah Chen",
    authorAvatarUrl: null,
    color: "#3182ce",
    createdAt: "2025-04-02T10:00:00Z",
  },
  {
    id: "a3",
    pieceId: "p1",
    pageNumber: 2,
    x: 0.3,
    y: 0.4,
    type: "fingering",
    content: "4-3-2-1 shift here",
    authorId: "u2",
    authorName: "Marcus Webb",
    authorAvatarUrl: null,
    color: "#38a169",
    createdAt: "2025-04-03T10:00:00Z",
  },
  {
    id: "a4",
    pieceId: "p1",
    pageNumber: 3,
    x: 0.7,
    y: 0.5,
    type: "note",
    content: "Breathe here — don't rush into the next phrase",
    authorId: "u1",
    authorName: "Sarah Chen",
    authorAvatarUrl: null,
    color: "#d69e2e",
    createdAt: "2025-04-04T10:00:00Z",
  },
  {
    id: "a5",
    pieceId: "p7",
    pageNumber: 1,
    x: 0.15,
    y: 0.25,
    type: "note",
    content: "D Dorian — root is D, play the mode freely",
    authorId: "u1",
    authorName: "Sarah Chen",
    authorAvatarUrl: null,
    color: "#3182ce",
    createdAt: "2025-04-05T10:00:00Z",
  },
];

export const pieceVersions: PieceVersion[] = [
  {
    id: "v1",
    pieceId: "p1",
    versionNumber: 1,
    label: "v1 — Initial upload",
    changelog: "Original score uploaded from library archives.",
    uploadedBy: "Sarah Chen",
    uploadedAt: "2025-01-15T09:00:00Z",
    pageCount: 5,
    isCurrent: false,
  },
  {
    id: "v2",
    pieceId: "p1",
    versionNumber: 2,
    label: "v2 — Bowings added",
    changelog: "String bowings and articulation marks added by concertmaster.",
    uploadedBy: "Sarah Chen",
    uploadedAt: "2025-02-20T09:00:00Z",
    pageCount: 6,
    isCurrent: false,
  },
  {
    id: "v3",
    pieceId: "p1",
    versionNumber: 3,
    label: "v3 — Final rehearsal edition",
    changelog: "Tempo markings updated per conductor notes. Cut measures 203-215.",
    uploadedBy: "Sarah Chen",
    uploadedAt: "2025-04-01T09:00:00Z",
    pageCount: 6,
    isCurrent: true,
  },
  {
    id: "v4",
    pieceId: "p7",
    versionNumber: 1,
    label: "v1 — Lead sheets",
    changelog: "Original lead sheets from the Miles Davis Real Book.",
    uploadedBy: "Sarah Chen",
    uploadedAt: "2025-01-22T09:00:00Z",
    pageCount: 2,
    isCurrent: true,
  },
];

// ── Activity feed ──────────────────────────────────────────────────────────

export const activityItems = [
  {
    id: "act1",
    type: "piece_added" as const,
    description: "Added 'Symphony No. 5' to Opening Night Gala",
    timestamp: "2025-07-14T14:30:00Z",
    userName: "Sarah Chen",
    userAvatarUrl: null,
    ensembleName: "Westfield Symphony Orchestra",
    concertName: "Opening Night Gala",
    pieceName: "Symphony No. 5 in C minor",
  },
  {
    id: "act2",
    type: "annotation_added" as const,
    description: "Added annotation on p.1 of 'Symphony No. 5'",
    timestamp: "2025-07-14T11:15:00Z",
    userName: "Marcus Webb",
    userAvatarUrl: null,
    ensembleName: "Westfield Symphony Orchestra",
    concertName: "Opening Night Gala",
    pieceName: "Symphony No. 5 in C minor",
  },
  {
    id: "act3",
    type: "version_uploaded" as const,
    description: "Uploaded v3 of 'Symphony No. 5 in C minor'",
    timestamp: "2025-07-13T16:00:00Z",
    userName: "Sarah Chen",
    userAvatarUrl: null,
    ensembleName: "Westfield Symphony Orchestra",
    concertName: "Opening Night Gala",
    pieceName: "Symphony No. 5 in C minor",
  },
  {
    id: "act4",
    type: "concert_created" as const,
    description: "Created concert folder 'Baroque & Beyond'",
    timestamp: "2025-07-12T09:30:00Z",
    userName: "Sarah Chen",
    userAvatarUrl: null,
    ensembleName: "Westfield Symphony Orchestra",
    concertName: "Baroque & Beyond",
    pieceName: null,
  },
  {
    id: "act5",
    type: "member_joined" as const,
    description: "James Okoro joined Chamber Winds Quintet",
    timestamp: "2025-07-11T10:00:00Z",
    userName: "James Okoro",
    userAvatarUrl: null,
    ensembleName: "Chamber Winds Quintet",
    concertName: null,
    pieceName: null,
  },
];

// ── Session store (simple in-memory) ────────────────────────────────────────

/** Maps token → userId */
export const sessions = new Map<string, string>();

/** Generate a demo bearer token */
export function createToken(userId: string): string {
  const token = `demo-token-${userId}-${Date.now()}`;
  sessions.set(token, userId);
  return token;
}

/** Lookup user by bearer token */
export function getUserFromToken(token: string): User | undefined {
  const userId = sessions.get(token);
  if (!userId) return undefined;
  return users.find((u) => u.id === userId);
}
