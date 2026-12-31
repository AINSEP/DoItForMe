import { createWebSpeechVoiceSource } from '@jini-ai/voice/browser';

const recognition = () => createWebSpeechVoiceSource({ language: navigator.language });
const isAvailable = () => recognition().isAvailable();
const createCapture = () => recognition().createCapture();

// The browser picks the recognition service, so audio leaves this computer. Voice settings must say so.
export const audioProvider = { sendsToBrowserService: true, isAvailable, createCapture };
