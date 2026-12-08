import { SchedulerClient, } from "@aws-sdk/client-scheduler";
import { AssumeRoleCommand, STSClient } from "@aws-sdk/client-sts";
import { createHash } from "node:crypto";

export const AWS_REGION = process.env.AWS_REGION ?? "us-west-2";
export const SCHEDULE_GROUP = "email-schedules";
export const SES_TARGET_ARN = "arn:aws:scheduler:::aws-sdk:ses:sendEmail";

const sts = new STSClient({ region: AWS_REGION });

export async function getSchedulerClient(
  stsClient: STSClient = sts
): Promise<SchedulerClient> {
  const roleArn = process.env.EVENTBRIDGE_CONTROL_ROLE_ARN;

  if (!roleArn) {
    throw new Error(
      "Missing required environment variable: EVENTBRIDGE_CONTROL_ROLE_ARN"
    );
  }

  const { Credentials: credentials } = await stsClient.send(
    new AssumeRoleCommand({
      RoleArn: roleArn,
      RoleSessionName: "hartnell-mailing-hub-eventbridge",
    })
  );

  if (!credentials || !credentials.AccessKeyId || !credentials.SecretAccessKey || !credentials.SessionToken
  ) {
    throw new Error("Credentials not found for EventBridge Scheduler.");
  }

  return new SchedulerClient({
    region: AWS_REGION,
    credentials: {
      accessKeyId: credentials.AccessKeyId,
      secretAccessKey: credentials.SecretAccessKey,
      sessionToken: credentials.SessionToken,
    },
  });
}

function userKey(subject: string): string {
  return createHash("sha256").update(subject).digest("hex").slice(0, 12);
}

export function scheduleNamePrefix(subject: string): string {
  return `hartnell-${userKey(subject)}-`;
}

export function createScheduleName(subject: string): string {
  return `${scheduleNamePrefix(subject)}${crypto.randomUUID()}`;
}

export function isOwnedSchedule(subject: string, scheduleName: string): boolean {
  return scheduleName.startsWith(scheduleNamePrefix(subject));
}

export function scheduleExpression(date: Date): string {
  return `at(${date.toISOString().replace(/\.\d{3}Z$/, "")})`;
}

export function dateFromScheduleExpression(expression: string): string | undefined {
  const match = /^at\((.+)\)$/.exec(expression);
  if (!match) {
    return undefined;
  }

  // ScheduleExpressionTimezone is set to UTC when schedules are created.
  // Making sure the date is correct by appending a 'Z' if the value 
  // doesn't already have a timezone offset.
  const value = match[1];
  const utcValue = /(?:Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`;
  const date = new Date(utcValue);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}
