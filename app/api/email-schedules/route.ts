import { CreateScheduleCommand, GetScheduleCommand, ListSchedulesCommand } from "@aws-sdk/client-scheduler";
import { NextRequest, NextResponse } from "next/server";
import { json, requireStorageUser } from "@/lib/storage/http";
import { sanitizeEmailHtml } from "@/lib/sanitizeHtml";
import {
  createScheduleName,
  dateFromScheduleExpression,
  getSchedulerClient,
  isOwnedSchedule,
  scheduleExpression,
  scheduleNamePrefix,
  SCHEDULE_GROUP,
  SES_TARGET_ARN,
} from "@/lib/emailSchedules";

function parseAddresses(value: unknown, fieldName: string): string[] {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new Error(`${fieldName} must be an array.`);
  }

  const addresses = value.map((address) => {
    if (typeof address !== "string") {
      throw new Error(`${fieldName} contains an invalid email address.`);
    }

    const trimmed = address.trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      throw new Error(`Invalid email address: ${trimmed}`);
    }

    return trimmed;
  });

  return addresses;
}

interface ScheduleTargetInput {
  Source?: string;
  Destination?: {
    ToAddresses?: string[];
    CcAddresses?: string[];
    BccAddresses?: string[];
  };
  Message?: {
    Subject?: { Data?: string; Charset?: string };
    Body?: {
      Html?: { Data?: string; Charset?: string };
      Text?: { Data?: string; Charset?: string };
    };
  };
}

interface ScheduleDetails {
  name: string;
  scheduleArn?: string;
  state?: string;
  sendAt?: string;
  subject: string;
  recipientCount: number;
}

function parseTargetInput(input: string | undefined): ScheduleTargetInput {
  if (!input) {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(input);
    return parsed && typeof parsed === "object"
      ? (parsed as ScheduleTargetInput)
      : {};
  } catch {
    return {};
  }
}

function scheduleDetails(
  schedule: {
    Name?: string;
    Arn?: string;
    State?: string;
    ScheduleExpression?: string;
    Target?: { Input?: string };
  }
): ScheduleDetails | undefined {
  if (!schedule.Name) {
    return undefined;
  }

  const input = parseTargetInput(schedule.Target?.Input);
  const destination = input.Destination;
  const recipientCount = [
    ...(destination?.ToAddresses ?? []),
    ...(destination?.CcAddresses ?? []),
    ...(destination?.BccAddresses ?? []),
  ].length;

  return {
    name: schedule.Name,
    scheduleArn: schedule.Arn,
    state: schedule.State,
    sendAt: schedule.ScheduleExpression
      ? dateFromScheduleExpression(schedule.ScheduleExpression)
      : undefined,
    subject: input.Message?.Subject?.Data ?? "No subject",
    recipientCount,
  };
}

async function listUserSchedules(subject: string): Promise<ScheduleDetails[]> {
  const scheduler = await getSchedulerClient();
  const names: string[] = [];
  let nextToken: string | undefined;

  do {
    const response = await scheduler.send(
      new ListSchedulesCommand({
        GroupName: SCHEDULE_GROUP,
        NamePrefix: scheduleNamePrefix(subject),
        NextToken: nextToken,
      })
    );

    for (const summary of response.Schedules ?? []) {
      if (summary.Name && isOwnedSchedule(subject, summary.Name)) {
        names.push(summary.Name);
      }
    }

    nextToken = response.NextToken;
  } while (nextToken);

  const schedules = await Promise.all(
    names.map((name) =>
      scheduler.send(
        new GetScheduleCommand({
          GroupName: SCHEDULE_GROUP,
          Name: name,
        })
      )
    )
  );

  return schedules
    .map((schedule) => scheduleDetails(schedule))
    .filter((schedule): schedule is ScheduleDetails => Boolean(schedule))
    .sort((a, b) => (a.sendAt ?? "").localeCompare(b.sendAt ?? ""));
}

export async function GET(request: NextRequest) {
  const user = await requireStorageUser(request);
  if (user instanceof NextResponse) {
    return user;
  }

  try {
    return json({ schedules: await listUserSchedules(user.subject) });
  } catch (error) {
    console.error("Unable to list email schedules:", error);
    return json({ error: "Unable to load scheduled emails." }, 502);
  }
}

export async function POST(request: NextRequest) {
  const user = await requireStorageUser(request);

  if (user instanceof NextResponse) {
    return user;
  }

  const controlRoleArn = process.env.EVENTBRIDGE_CONTROL_ROLE_ARN;
  const fromAddress = process.env.SES_FROM_ADDRESS;

  if (!controlRoleArn || !fromAddress) {
    return NextResponse.json(
      { error: "EventBridge and SES environment variables are missing." },
      { status: 500 }
    );
  }

  try {
    const body = await request.json();
    const {sendAt, to, cc, bcc, subject, html, text} = body;

    if (!subject || typeof subject !== "string") {
      return NextResponse.json(
        { error: "A subject is required." },
        { status: 400 }
      );
    }

    if ((!html || typeof html !== "string") && (!text || typeof text !== "string")) {
      return NextResponse.json(
        { error: "HTML or text email content is required." },
        { status: 400 }
      );
    }

    const toAddresses = parseAddresses(to, "to");
    const ccAddresses = parseAddresses(cc, "cc");
    const bccAddresses = parseAddresses(bcc, "bcc");
    const totalRecipients = toAddresses.length + ccAddresses.length + bccAddresses.length;

    if (totalRecipients === 0) {
      return NextResponse.json(
        { error: "At least one recipient is required." },
        { status: 400 }
      );
    }

    if (totalRecipients > 50) {
      return NextResponse.json(
        {
          error:
            "This first scheduling version supports up to 50 recipients.",
        },
        { status: 400 }
      );
    }

    if (typeof sendAt !== "string") {
      return NextResponse.json(
        { error: "sendAt must be a date and time." },
        { status: 400 }
      );
    }

    const sendDate = new Date(sendAt);

    if (Number.isNaN(sendDate.getTime()) || sendDate <= new Date()) {
      return NextResponse.json(
        { error: "sendAt must be a valid future date." },
        { status: 400 }
      );
    }

    const destination: {
      ToAddresses: string[];
      CcAddresses?: string[];
      BccAddresses?: string[];
    } = {
      ToAddresses: toAddresses,
    };

    if (ccAddresses.length > 0) {
      destination.CcAddresses = ccAddresses;
    }

    if (bccAddresses.length > 0) {
      destination.BccAddresses = bccAddresses;
    }

    const messageBody: {
      Html?: { Data: string; Charset: string };
      Text?: { Data: string; Charset: string };
    } = {};

    if (typeof html === "string" && html.trim()) {
      messageBody.Html = {
        Data: sanitizeEmailHtml(html),
        Charset: "UTF-8",
      };
    }

    if (typeof text === "string" && text.trim()) {
      messageBody.Text = {
        Data: text,
        Charset: "UTF-8",
      };
    }

    const scheduleName = createScheduleName(user.subject);
    const targetRoleArn = process.env.SES_ROLE_ARN;

    if (!targetRoleArn) {
      return NextResponse.json(
        { error: "The EventBridge target role is not configured." },
        { status: 500 }
      );
    }

    const scheduler = await getSchedulerClient();

    const result = await scheduler.send(
      new CreateScheduleCommand({
        Name: scheduleName,
        GroupName: SCHEDULE_GROUP,
        ScheduleExpression: scheduleExpression(sendDate),
        ScheduleExpressionTimezone: "UTC",
        FlexibleTimeWindow: {
          Mode: "OFF",
        },
        ActionAfterCompletion: "DELETE",
        Target: {
          Arn: SES_TARGET_ARN,
          // This is the role EventBridge assumes when the schedule executes.
          RoleArn: targetRoleArn,
          Input: JSON.stringify({
            Source: fromAddress,
            Destination: destination,
            Message: {
              Subject: {
                Data: subject,
                Charset: "UTF-8",
              },
              Body: messageBody,
            },
          }),
        },
      })
    );

    return json({
      scheduled: true,
      scheduleName,
      scheduleArn: result.ScheduleArn,
    });
  } catch (error) {
    console.error("Unable to create email schedule:", error);

    return NextResponse.json(
      { error: "Unable to schedule the email." },
      { status: 500 }
    );
  }
}
