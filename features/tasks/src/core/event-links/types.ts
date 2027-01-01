export type EventLink = {
  id: string;
  name: string;
  paused: boolean;
  profile: 'standard' | 'github';
  targetId: string;
  priority?: 'low' | 'normal' | 'high';
  labels?: readonly string[];
  fields: { title: string; details?: string; fallbackTitle: string };
};

export type EventProof = {
  standard?: { id?: string; timestamp?: string; signature?: string };
  github?: { signature?: string };
};

export type MappedEvent = {
  id: string;
  duplicateKey: string;
  bodyHash: string;
  receivedAt: number;
  fields: { title: string; details?: string } | null;
};

export type EventReceiverPorts = {
  onFailure?: (error: Error) => void;
  findLink: (id: string) => EventLink | undefined;
  secrets: (link: EventLink, now: number) => Promise<readonly Uint8Array[]>;
  verify: (input: { profile: EventLink['profile']; body: Uint8Array; proof: EventProof;
    keys: readonly Uint8Array[]; now: number }) => Pick<MappedEvent, 'duplicateKey' | 'bodyHash'> | undefined;
  record: (link: EventLink, event: MappedEvent) => boolean;
  now: () => number;
  newId: () => string;
};

export type EventTaskSource = { linkId: string; linkName: string; labels: readonly string[] };
