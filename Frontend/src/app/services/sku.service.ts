import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  Observable,
  timeout
} from 'rxjs';

export interface SkuEntry {
  id: number;

  brand: string | null;
  series: string | null;
  model: string | null;

  opt1: string | null;
  opt2: string | null;
  opt3: string | null;
  opt4: string | null;

  colour: string | null;
  grade: string | null;

  identifiers: string;
  sku: string;

  created_by: string;
  created_at: string;

  deleted: boolean;
  deleted_by: string | null;
  deleted_at: string | null;
}

export interface CreateSkuRequest {
  brand: string;
  series: string;
  model: string;

  opt1: string;
  opt2: string;
  opt3: string;
  opt4: string;

  colour: string;
  grade: string;

  createdBy: string;

  allowDuplicate?: boolean;
}

export interface DatabaseTestResponse {
  message: string;
  time: string;
}

@Injectable({
  providedIn: 'root'
})
export class SkuService {
  private readonly serverAddressStorageKey =
    'sku-generator-server-address';

  private readonly defaultServerAddress =
    'http://localhost:3000';

  constructor(
    private http: HttpClient
  ) {}

  getServerAddress(): string {
    const savedAddress =
      localStorage.getItem(
        this.serverAddressStorageKey
      );

    if (
      savedAddress &&
      savedAddress.trim()
    ) {
      return savedAddress;
    }

    return this.defaultServerAddress;
  }

  connectToSkuEvents(): EventSource {
    return new EventSource(
      `${this.getServerAddress()}/api/events`
    );
  }

  setServerAddress(
    address: string
  ): string {
    let cleanedAddress =
      address.trim();

    if (!cleanedAddress) {
      throw new Error(
        'Server address cannot be empty.'
      );
    }

    if (
      !cleanedAddress.startsWith('http://') &&
      !cleanedAddress.startsWith('https://')
    ) {
      cleanedAddress =
        `http://${cleanedAddress}`;
    }

    cleanedAddress =
      cleanedAddress.replace(/\/+$/, '');

    localStorage.setItem(
      this.serverAddressStorageKey,
      cleanedAddress
    );

    return cleanedAddress;
  }

  resetServerAddress(): void {
    localStorage.removeItem(
      this.serverAddressStorageKey
    );
  }

  testConnection(
  address?: string
): Observable<DatabaseTestResponse> {
  let serverAddress =
    address?.trim() ||
    this.getServerAddress();

  if (
    !serverAddress.startsWith('http://') &&
    !serverAddress.startsWith('https://')
  ) {
    serverAddress =
      `http://${serverAddress}`;
  }

  serverAddress =
    serverAddress.replace(/\/+$/, '');

  return this.http
    .get<DatabaseTestResponse>(
      `${serverAddress}/api/database-test`
    )
    .pipe(
      timeout(5000)
    );
}

  private get apiUrl(): string {
    return `${this.getServerAddress()}/api/skus`;
  }

  getAll(): Observable<SkuEntry[]> {
    return this.http.get<SkuEntry[]>(
      this.apiUrl
    );
  }

  getActive(): Observable<SkuEntry[]> {
    return this.http.get<SkuEntry[]>(
      `${this.apiUrl}/active`
    );
  }

  getDeleted(): Observable<SkuEntry[]> {
    return this.http.get<SkuEntry[]>(
      `${this.apiUrl}/deleted`
    );
  }

  create(
    data: CreateSkuRequest
  ): Observable<{
    message: string;
    entry: SkuEntry;
  }> {
    return this.http.post<{
      message: string;
      entry: SkuEntry;
    }>(
      this.apiUrl,
      data
    );
  }

  checkDuplicate(
    data: CreateSkuRequest
  ): Observable<{
    duplicate: boolean;
    existingEntry: SkuEntry | null;
  }> {
    return this.http.post<{
      duplicate: boolean;
      existingEntry: SkuEntry | null;
    }>(
      `${this.apiUrl}/check-duplicate`,
      data
    );
  }

  softDelete(
    id: number,
    deletedBy: string
  ): Observable<{
    message: string;
    entry: SkuEntry;
  }> {
    return this.http.patch<{
      message: string;
      entry: SkuEntry;
    }>(
      `${this.apiUrl}/${id}/delete`,
      {
        deletedBy
      }
    );
  }

  restore(
    id: number
  ): Observable<{
    message: string;
    entry: SkuEntry;
  }> {
    return this.http.patch<{
      message: string;
      entry: SkuEntry;
    }>(
      `${this.apiUrl}/${id}/restore`,
      {}
    );
  }

  permanentlyDelete(
    id: number
  ): Observable<{
    message: string;
    entry: SkuEntry;
  }> {
    return this.http.delete<{
      message: string;
      entry: SkuEntry;
    }>(
      `${this.apiUrl}/${id}`
    );
  }
}