import type { ComponentType, ReactNode } from 'react';

export type Translate = (key: string, values?: Record<string, string | number>) => string;
export type Formats = { t: Translate; locale: string; number: (value: number) => string };
export type PageDialog = ComponentType<{ title: string; close: () => void; children: ReactNode }>;
export type DesignModal = ComponentType<{ title: string; onClose: () => void; children: ReactNode; className?: string }>;
