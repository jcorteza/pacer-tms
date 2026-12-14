import { ArgumentsHost, BadRequestException, Catch, ConflictException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

/** Postgres SQLSTATE → the HTTP error a client can act on. */
const STATUS_BY_SQLSTATE: Record<string, () => Error> = {
  '23505': () => new ConflictException('A row with that unique value already exists'),
  '23503': () => new BadRequestException('A referenced row does not exist'),
  '23502': () => new BadRequestException('A required value is missing'),
  '23514': () => new BadRequestException('A value violates a table rule'),
  '22001': () => new BadRequestException('A value is too long'),
  '22P02': () => new BadRequestException('A value has an invalid format'),
};

/** Rules a person can break by what they type, so the message says which. These take priority over the above. */
const ERROR_BY_CONSTRAINT: Record<string, () => Error> = {
  carriers_live_name: () => new ConflictException('A carrier with this name already exists'),
  carrier_invoices_live_number: () => new ConflictException('That carrier has already sent an invoice with this number'),
  invoices_live_order: () => new ConflictException('This order already has an invoice'),
  clients_live_name: () => new ConflictException('A client with this name already exists'),
  users_email_key: () => new ConflictException('Email is already used by another user'),
  users_not_own_manager: () => new BadRequestException('Manager cannot be the user themselves'),
};

type PostgresError = { code?: string; constraint?: string };
type DriverError = PostgresError & { cause?: PostgresError };

/** Drizzle wraps the driver error, so Postgres's details are on `cause` when present. */
const postgresError = (error: DriverError): PostgresError => error.cause ?? error;

/** Turns known database failures into 4xx responses; everything else keeps Nest's default handling. */
@Catch()
export class PostgresExceptionFilter extends BaseExceptionFilter {
  override catch(error: unknown, host: ArgumentsHost) {
    const { code = '', constraint = '' } = postgresError(error as DriverError) ?? {};
    const toHttp = ERROR_BY_CONSTRAINT[constraint] ?? STATUS_BY_SQLSTATE[code];
    super.catch(toHttp ? toHttp() : error, host);
  }
}
