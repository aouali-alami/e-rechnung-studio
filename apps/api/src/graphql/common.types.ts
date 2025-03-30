import { Field, InputType, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import {
  ActorType,
  DocumentFormat,
  InvoiceStatus,
  InvoiceType,
  MemberRole,
  ProcessingStatus,
  ReceiveSource,
} from '@prisma/client';
import { CentsScalar } from './scalars';

registerEnumType(InvoiceStatus, { name: 'InvoiceStatus' });
registerEnumType(InvoiceType, { name: 'InvoiceType' });
registerEnumType(DocumentFormat, { name: 'DocumentFormat' });
registerEnumType(ProcessingStatus, { name: 'ProcessingStatus' });
registerEnumType(ReceiveSource, { name: 'ReceiveSource' });
registerEnumType(MemberRole, { name: 'MemberRole' });
registerEnumType(ActorType, { name: 'ActorType' });

export enum Severity {
  ERROR = 'ERROR',
  WARNING = 'WARNING',
  INFO = 'INFO',
}
registerEnumType(Severity, { name: 'Severity' });

@ObjectType({ description: 'An amount in minor units with its currency' })
export class Money {
  @Field(() => CentsScalar, { description: 'Amount in cents (hundredths)' })
  amount: number;

  @Field({ description: 'ISO 4217 currency code' })
  currency: string;
}

@ObjectType()
export class PageInfo {
  @Field()
  hasNextPage: boolean;

  @Field()
  hasPreviousPage: boolean;

  @Field(() => String, { nullable: true })
  startCursor: string | null;

  @Field(() => String, { nullable: true })
  endCursor: string | null;
}

@ObjectType()
export class ValidationIssue {
  @Field({ description: 'Rule id, e.g. BR-DE-15, or a schema error code' })
  ruleId: string;

  @Field(() => Severity)
  severity: Severity;

  @Field(() => String, { nullable: true, description: 'Canonical model path for highlighting' })
  field: string | null;

  @Field({ description: 'Plain-language message in the requested language' })
  message: string;

  @Field(() => String, { nullable: true, description: 'How to fix it' })
  hint: string | null;

  @Field({ description: 'Original validator text' })
  technicalMessage: string;
}

@ObjectType()
export class ValidationReport {
  @Field()
  valid: boolean;

  @Field(() => String, { nullable: true })
  scenario: string | null;

  @Field(() => [ValidationIssue])
  errors: ValidationIssue[];

  @Field(() => [ValidationIssue])
  warnings: ValidationIssue[];

  @Field(() => String, { nullable: true })
  validatorVersion: string | null;
}

@InputType()
export class PageInput {
  @Field(() => Int, { nullable: true, defaultValue: 20 })
  first?: number;

  @Field(() => String, { nullable: true })
  after?: string | null;
}
