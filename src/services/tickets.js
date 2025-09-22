import { ddb } from "../aws/dynamo.js";
import { PutCommand, GetCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { v4 as uuid } from "uuid";

const TICKETS = process.env.DYNAMO_TICKETS_TABLE;

export async function listTickets() {
  try {
    const now = Math.floor(Date.now() / 1000);
    const res = await ddb.send(new ScanCommand({
      TableName: TICKETS,
      FilterExpression: "expires_at > :now",
      ExpressionAttributeValues: { ":now": now }
    }));
    // Sort by event.time
    const sorted = (res.Items || []).sort((a, b) => {
      return a.event.time - b.event?.time;
    });
    return sorted;
  } catch (error) {
    console.error('Error listing tickets:', error);
    return [];
  }
}

export async function createTicket(data) {
  // simple UUID; swap to counter pattern later if you want 0..N
  const ticket_id = `t_${uuid()}`;
  await ddb.send(new PutCommand({
    TableName: TICKETS,
    Item: { ticket_id, ...data },
    ConditionExpression: "attribute_not_exists(ticket_id)"
  }));
  return { ticket_id };
}

export async function getTicket(ticket_id) {
  const res = await ddb.send(new GetCommand({
    TableName: TICKETS,
    Key: { ticket_id }
  }));
  return res.Item ?? null;
}

// Reserve tickets using a tickets array (each with tier_id and amount)
export async function reserveTicket(ticket_id, amount, tickets) {
  const res = await ddb.send(new GetCommand({
    TableName: TICKETS,
    Key: { ticket_id }
  }));
  if (!res.Item) throw new Error('Ticket not found');

  let tiers = res.Item.tiers || [];
  for (const t of tickets) {
    if (t.tier && t.tier.tier_id != null) {
      tiers = tiers.map(tier =>
        String(tier.tier_id) === String(t.tier.tier_id)
          ? { ...tier, valid_ticket_amount: Math.max(0, (tier.valid_ticket_amount || 0) - t.amount) }
          : tier
      );
    }
  }

  try {
    await ddb.send(new UpdateCommand({
      TableName: TICKETS,
      Key: { ticket_id },
      UpdateExpression: "SET available = available - :amount, tiers = :tiers",
      ConditionExpression: "available >= :amount",
      ExpressionAttributeValues: {
        ":amount": amount,
        ":tiers": tiers
      }
    }));
  } catch (err) {
    if (err && err.name === 'ConditionalCheckFailedException') {
      throw new Error('Not enough tickets available');
    }
    throw err;
  }
}

// Release tickets back to available
export async function releaseTicket(cart_ticket) {
  const ticketId = cart_ticket.ticket_id;
  const amount = cart_ticket.amount;
  console.log('Releasing ticket:', cart_ticket);
  const ticket = await ddb.send(new GetCommand({
    TableName: TICKETS,
    Key: { ticket_id: ticketId }
  }));
  if (!ticket.Item) throw new Error('Ticket not found');

  let tiers = ticket.Item.tiers || [];

  tiers = tiers.map(tier => {
    if (String(cart_ticket.tier.tier_id) === String(tier.tier_id)) {
      // Use original_valid_ticket_amount if present, otherwise don't exceed original
      return {
        ...tier,
        valid_ticket_amount: Math.min(tier.original_valid_ticket_amount, tier.valid_ticket_amount + amount)
      };
    }
    return tier;
  });

  await ddb.send(new UpdateCommand({
    TableName: TICKETS,
    Key: { ticket_id: ticketId },
    UpdateExpression: "SET available = available + :amount, tiers = :tiers",
    ExpressionAttributeValues: {
      ":amount": amount,
      ":tiers": tiers
    }
  }));

  return { ok: true };
}