import type { LocalBookingData, LocalListingStatus } from '@small-city-basketball/contracts';
import { ApiError } from './client';
import type { ApiClient } from './client';

export interface CourtListing {
  id: string;
  title: string;
  address: string;
  kind: 'COURT';
  status: LocalListingStatus;
  version: number;
  published: boolean;
  capabilities: { canManage: boolean };
}
export interface CourtSlot {
  id: string;
  listingId: string;
  startsAt: string;
  endsAt: string;
  status: 'OPEN' | 'CLOSED';
  version: number;
}
export interface CourtDetail {
  listing: Omit<CourtListing, 'capabilities'>;
  capabilities: { canManage: boolean };
  terms: string;
  slots: CourtSlot[];
}
export interface SlotReceipt {
  resourceType: 'LISTING';
  resourceId: string;
  version: number;
  slotId?: string;
}
export type SlotWrite =
  | {
      kind: 'OPEN';
      listingId: string;
      input: { commandId: string; expectedVersion: number; startsAt: string; endsAt: string };
    }
  | {
      kind: 'CLOSE';
      listingId: string;
      slotId: string;
      input: { commandId: string; expectedVersion: number; reason: string };
    };

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const string = (v: unknown): v is string => typeof v === 'string';
const resource = (v: unknown): v is string =>
  string(v) &&
  /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(v) &&
  !['constructor', 'prototype', '__proto__'].includes(v);
const version = (v: unknown) => Number.isSafeInteger(v) && Number(v) > 0;
const timestamp = (v: unknown): v is string =>
  string(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));
const listingStates = ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'];
const bookingStates = [
  'HELD',
  'REQUESTED',
  'CONFIRMED',
  'ARRIVED',
  'DELIVERED',
  'COMPLETED',
  'DECLINED',
  'CANCELLED',
  'EXPIRED',
  'DISPUTED',
];
function invalid(): never {
  throw new ApiError(200, 'INVALID_RESPONSE', '场馆预约资料不完整，请重新读取；未切换到演示数据');
}
function id(value: string): string {
  if (!resource(value)) throw new ApiError(0, 'INVALID_RESOURCE_ID', '资源编号无效');
  return encodeURIComponent(value);
}
function listing(v: unknown): v is Omit<CourtListing, 'capabilities'> {
  return (
    record(v) &&
    resource(v.id) &&
    string(v.title) &&
    string(v.address) &&
    v.kind === 'COURT' &&
    listingStates.includes(String(v.status)) &&
    version(v.version) &&
    typeof v.published === 'boolean'
  );
}
function capabilities(v: unknown): v is { canManage: boolean } {
  return record(v) && typeof v.canManage === 'boolean';
}
function slot(v: unknown, listingId: string): v is CourtSlot {
  return (
    record(v) &&
    resource(v.id) &&
    v.listingId === listingId &&
    timestamp(v.startsAt) &&
    timestamp(v.endsAt) &&
    Date.parse(v.startsAt) < Date.parse(v.endsAt) &&
    ['OPEN', 'CLOSED'].includes(String(v.status)) &&
    version(v.version)
  );
}
function booking(v: unknown): v is LocalBookingData {
  return (
    record(v) &&
    resource(v.id) &&
    resource(v.listingId) &&
    resource(v.slotId) &&
    string(v.title) &&
    string(v.address) &&
    v.kind === 'COURT' &&
    bookingStates.includes(String(v.status)) &&
    version(v.version) &&
    timestamp(v.startsAt) &&
    timestamp(v.endsAt) &&
    Date.parse(v.startsAt) < Date.parse(v.endsAt) &&
    string(v.terms) &&
    (v.reason === null || string(v.reason)) &&
    v.paymentStatus === 'NOT_ENABLED' &&
    ['BUYER', 'PROVIDER', 'ADMIN'].includes(String(v.canActAs))
  );
}
function receipt(v: unknown): v is SlotReceipt {
  return (
    record(v) &&
    v.resourceType === 'LISTING' &&
    resource(v.resourceId) &&
    version(v.version) &&
    (v.slotId === undefined || resource(v.slotId))
  );
}

export function createYuwangApi(client: ApiClient, organizationId: string) {
  const root = `/v1/orgs/${id(organizationId)}/local-services`;
  return {
    async courts(): Promise<CourtListing[]> {
      const { data } = await client.request<unknown>(root);
      if (
        !record(data) ||
        !Array.isArray(data.listings) ||
        data.listings.length > 200 ||
        data.paymentStatus !== 'NOT_ENABLED'
      )
        invalid();
      const courts: CourtListing[] = [];
      for (const value of data.listings) {
        if (!record(value) || !string(value.kind)) invalid();
        if (value.kind !== 'COURT') continue;
        const access = value.capabilities;
        if (!listing(value) || !capabilities(access)) invalid();
        courts.push(value as CourtListing);
      }
      return courts;
    },
    async detail(listingId: string): Promise<CourtDetail> {
      const { data } = await client.request<unknown>(`${root}/listings/${id(listingId)}`);
      if (
        !record(data) ||
        !listing(data.listing) ||
        data.listing.id !== listingId ||
        !capabilities(data.capabilities) ||
        !string(data.terms) ||
        !Array.isArray(data.slots) ||
        data.slots.length > 200 ||
        !data.slots.every((v) => slot(v, listingId))
      )
        invalid();
      return data as unknown as CourtDetail;
    },
    async bookings(): Promise<{ items: LocalBookingData[]; limit: number }> {
      const { data } = await client.request<unknown>(`${root}/bookings`);
      if (
        !record(data) ||
        data.limit !== 200 ||
        !Array.isArray(data.items) ||
        data.items.length > 200 ||
        !data.items.every(booking)
      )
        invalid();
      return data as unknown as { items: LocalBookingData[]; limit: number };
    },
    async write(command: SlotWrite): Promise<SlotReceipt> {
      const path = `/v1/local-services/listings/${id(command.listingId)}/slots${command.kind === 'CLOSE' ? `/${id(command.slotId)}/close` : ''}`;
      const { data } = await client.request<unknown>(path, {
        method: 'POST',
        body: JSON.stringify(command.input),
      });
      if (
        !receipt(data) ||
        data.resourceId !== command.listingId ||
        (command.kind === 'CLOSE' && data.slotId !== command.slotId)
      )
        invalid();
      return data;
    },
    async receipt(command: SlotWrite): Promise<SlotReceipt> {
      const { data } = await client.request<unknown>(
        `/v1/local-services/receipts/${id(command.input.commandId)}`,
      );
      if (
        !receipt(data) ||
        data.resourceId !== command.listingId ||
        (command.kind === 'CLOSE' && data.slotId !== command.slotId)
      )
        invalid();
      return data;
    },
  };
}
