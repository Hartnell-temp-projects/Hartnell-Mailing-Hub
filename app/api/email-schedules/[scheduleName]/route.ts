import { DeleteScheduleCommand, GetScheduleCommand, UpdateScheduleCommand} from "@aws-sdk/client-scheduler";
import { NextRequest, NextResponse } from "next/server";
import { json, requireStorageUser } from "@/lib/storage/http";
import { sanitizeEmailHtml } from "@/lib/sanitizeHtml";
import {
  dateFromScheduleExpression,
  getSchedulerClient,
  isOwnedSchedule,
  scheduleExpression,
  SCHEDULE_GROUP,
  SES_TARGET_ARN,
} from "@/lib/emailSchedules";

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

function parseScheduleBody(body: unknown): {
  sendAt?: unknown;
  subject?: unknown;
} {
  return body && typeof body === "object"
    ? (body as { sendAt?: unknown; subject?: unknown })
    : {};
}

function validFutureDate(value: unknown): Date | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) || date <= new Date() ? undefined : date;
}

async function getOwnedSchedule(request: NextRequest, scheduleName: string) {
  const user = await requireStorageUser(request);
  if (user instanceof NextResponse) {
    return { response: user } as const;
  }

  if (!isOwnedSchedule(user.subject, scheduleName)) {
    return {
      response: json({ error: "Scheduled email not found." }, 404),
    } as const;
  }

  const scheduler = await getSchedulerClient();
  const schedule = await scheduler.send(
    new GetScheduleCommand({
      GroupName: SCHEDULE_GROUP,
      Name: scheduleName,
    })
  );

  if (!schedule.Name) {
    return {
      response: json({ error: "Scheduled email not found." }, 404),
    } as const;
  }

  return { user, scheduler, schedule } as const;
}

export async function PATCH(
  request: NextRequest,
  ctx: { params: Promise<{ scheduleName: string }> }
) {
  try {
    const { scheduleName } = await ctx.params;
    const result = await getOwnedSchedule(request, scheduleName);
    if ("response" in result) {
      return result.response;
    }
    
    const target = result.schedule.Target;
    const currentInput = parseTargetInput(target?.Input);
    const body = parseScheduleBody(await request.json());
    const currentSendAt = result.schedule.ScheduleExpression
      ? dateFromScheduleExpression(result.schedule.ScheduleExpression)
      : undefined;
    const sendDate = body.sendAt === undefined
      ? currentSendAt
        ? validFutureDate(currentSendAt)
        : undefined
      : validFutureDate(body.sendAt);

    if (!sendDate) {
      return json({ error: "sendAt must be a valid future date." }, 400);
    }

    const subject = body.subject === undefined
      ? currentInput.Message?.Subject?.Data
      : typeof body.subject === "string"
        ? body.subject.trim()
        : undefined;

    if (!subject) {
      return json({ error: "A subject is required." }, 400);
    }

    const roleArn = target?.RoleArn ?? process.env.SES_ROLE_ARN;
    if (!roleArn) {
      return json({ error: "The EventBridge target role is not configured." }, 500);
    }

    const updatedInput: ScheduleTargetInput = {
      Source: currentInput.Source ?? process.env.SES_FROM_ADDRESS,
      Destination: currentInput.Destination,
      Message: {
        Subject: {
          Data: subject,
          Charset: currentInput.Message?.Subject?.Charset ?? "UTF-8",
        },
        Body: currentInput.Message?.Body
          ? {
              ...currentInput.Message.Body,
              ...(currentInput.Message.Body.Html?.Data
                ? {
                    Html: {
                      ...currentInput.Message.Body.Html,
                      Data: sanitizeEmailHtml(currentInput.Message.Body.Html.Data),
                    },
                  }
                : {}),
            }
          : undefined,
      },
    };

    await result.scheduler.send(
      new UpdateScheduleCommand({
        Name: scheduleName,
        GroupName: SCHEDULE_GROUP,
        ScheduleExpression: scheduleExpression(sendDate),
        ScheduleExpressionTimezone:
          result.schedule.ScheduleExpressionTimezone ?? "UTC",
        FlexibleTimeWindow: result.schedule.FlexibleTimeWindow ?? { Mode: "OFF" },
        ActionAfterCompletion: result.schedule.ActionAfterCompletion ?? "DELETE",
        State: result.schedule.State,
        Target: {
          Arn: target?.Arn ?? SES_TARGET_ARN,
          RoleArn: roleArn,
          Input: JSON.stringify(updatedInput),
        },
      })
    );

    return json({
      updated: true,
      scheduleName,
      sendAt: sendDate.toISOString(),
      subject,
    });
  } catch (error) {
    console.error("Unable to update email schedule:", error);
    return json({ error: "Unable to update the scheduled email." }, 502);
  }
}

export async function DELETE(
  request: NextRequest,
  ctx: { params: Promise<{ scheduleName: string }> }
) {
  try {
    const { scheduleName } = await ctx.params;
    const result = await getOwnedSchedule(request, scheduleName);
    if ("response" in result) {
      return result.response;
    }

    await result.scheduler.send(
      new DeleteScheduleCommand({
        GroupName: SCHEDULE_GROUP,
        Name: scheduleName,
      })
    );

    return json({ deleted: true, scheduleName });
  } catch (error) {
    console.error("Unable to delete email schedule:", error);
    return json({ error: "Unable to delete the scheduled email." }, 502);
  }
}
