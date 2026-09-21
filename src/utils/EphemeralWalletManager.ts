import { Keypair, Transaction, VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { openDB, IDBPDatabase } from 'idb';

const DB_NAME = 'hoody_secure_vault';
const STORE_NAME = 'solana_wallets';
const DB_VERSION = 1;
const PBKDF2_ITERATIONS = 100_000;

export interface EncryptedWalletPayload {
  publicKey: string;
  cipherText: string;
  iv: string;
  salt: string;
  createdAt: number;
}

async function getVaultDB(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'publicKey' });
      }
    },
  });
}

async function deriveKeyFromPassphrase(
  passphrase: string,
  salt: Uint8Array,
  usage: KeyUsage[],
): Promise<CryptoKey> {
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase) as unknown as BufferSource,
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return window.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  );
}

const bufferToBase64 = (buffer: Uint8Array): string => btoa(String.fromCharCode(...buffer));
const base64ToBuffer = (value: string): Uint8Array => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));

export class EphemeralWalletManager {
  private static activeKeypair: Keypair | null = null;

  public static async createAndRegisterWallet(passphrase: string): Promise<{ publicKey: string; payload: EncryptedWalletPayload }> {
    if (passphrase.length < 6) throw new Error('Passphrase/PIN must be at least 6 characters.');
    const keypair = Keypair.generate();
    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const cipherBuffer = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      await deriveKeyFromPassphrase(passphrase, salt, ['encrypt']),
      keypair.secretKey as unknown as BufferSource,
    );
    const payload: EncryptedWalletPayload = {
      publicKey: keypair.publicKey.toBase58(),
      cipherText: bufferToBase64(new Uint8Array(cipherBuffer)),
      iv: bufferToBase64(iv),
      salt: bufferToBase64(salt),
      createdAt: Date.now(),
    };
    await (await getVaultDB()).put(STORE_NAME, payload);
    this.activeKeypair = keypair;
    return { publicKey: payload.publicKey, payload };
  }

  public static async unlockWallet(publicKey: string, passphrase: string): Promise<Keypair> {
    const payload: EncryptedWalletPayload | undefined = await (await getVaultDB()).get(STORE_NAME, publicKey);
    if (!payload) throw new Error(`Solana wallet not found for public key: ${publicKey}`);
    try {
      const decrypted = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: base64ToBuffer(payload.iv) as unknown as BufferSource },
        await deriveKeyFromPassphrase(passphrase, base64ToBuffer(payload.salt), ['decrypt']),
        base64ToBuffer(payload.cipherText) as unknown as BufferSource,
      );
      this.activeKeypair = Keypair.fromSecretKey(new Uint8Array(decrypted));
      return this.activeKeypair;
    } catch {
      throw new Error('Decryption failed. Incorrect passphrase or PIN.');
    }
  }

  public static signTransaction<T extends Transaction | VersionedTransaction>(transaction: T): T {
    if (!this.activeKeypair) throw new Error('Wallet is locked. Unlock or create a Solana wallet first.');
    if (transaction instanceof VersionedTransaction) transaction.sign([this.activeKeypair]);
    else transaction.partialSign(this.activeKeypair);
    return transaction;
  }

  public static async exportPrivateKeyBase58(publicKey: string, passphrase: string): Promise<string> {
    return bs58.encode((await this.unlockWallet(publicKey, passphrase)).secretKey);
  }

  public static lock(): void {
    this.activeKeypair = null;
  }

  public static isUnlocked(): boolean {
    return this.activeKeypair !== null;
  }

  public static getActivePublicKey(): string | null {
    return this.activeKeypair?.publicKey.toBase58() ?? null;
  }

  public static async listLocalWallets(): Promise<string[]> {
    const payloads: EncryptedWalletPayload[] = await (await getVaultDB()).getAll(STORE_NAME);
    return payloads.map((payload) => payload.publicKey);
  }

  public static async deleteWallet(publicKey: string): Promise<void> {
    await (await getVaultDB()).delete(STORE_NAME, publicKey);
    if (this.activeKeypair?.publicKey.toBase58() === publicKey) this.lock();
  }
}

export default EphemeralWalletManager;
