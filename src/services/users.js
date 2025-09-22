import { ddb } from "../aws/dynamo.js";
import { UpdateCommand, GetCommand } from "@aws-sdk/lib-dynamodb";
import { getTicket, reserveTicket, releaseTicket } from "./tickets.js";

const USERS = process.env.DYNAMO_USERS_TABLE;

function allocateTicketsByTier(ticketInfo, amount, now, event_name) {
    let returnTickets = []
    let tempAmount = amount;
    let tierIndex = 0;
    console.log(ticketInfo.tiers)
    while (tempAmount > 0) {
        if (!Array.isArray(ticketInfo.tiers) || tierIndex >= ticketInfo.tiers.length) {
            console.log('No more tiers available or no tiers defined');
            returnTickets.push({ cart_ticket_id: tierIndex, ticket_id: ticketInfo.ticket_id, tier: { price: ticketInfo.price }, amount: tempAmount, event_name });
            break;
        }
        const tier = ticketInfo.tiers[tierIndex];
        if (tier.expires_at > now && tier.valid_ticket_amount > 0) {
            const ticketsToBuyForThisTier = Math.min(tier.valid_ticket_amount, tempAmount);
            returnTickets.push({ cart_ticket_id: tierIndex, ticket_id: ticketInfo.ticket_id, tier: tier, amount: ticketsToBuyForThisTier, event_name });
            tempAmount -= ticketsToBuyForThisTier;
        } else {
            console.log(`Skipping tier ${tier.tier_id} due to expiration or invalid amount`);
        }
        tierIndex++;
    }
    return returnTickets;
}

export async function fetchUser(userId) {
    const res = await ddb.send(new GetCommand({
        TableName: USERS,
        Key: { user_id: userId }
    }));
    return res.Item ?? null;
}

export async function fetchCart(userId) {
    const res = await ddb.send(new GetCommand({
        TableName: USERS,
        Key: { user_id: userId }
    }));
    return res.Item?.cart ?? null;
}

export async function addToCart(userId, ticketId, amount, event_name) {
    // Check ticket availability
    const ticketInfo = await getTicket(ticketId);
    if (!ticketInfo) {
        throw new Error("Ticket not found");
    }
    const now = Math.floor(Date.now() / 1000);
    if (ticketInfo.expires_at <= now) {
        throw new Error("Ticket sale has expired");
    }
    if (ticketInfo.available < amount) {
        throw new Error("Not enough tickets available");
    }

    // Fetch user
    const user = await ddb.send(new GetCommand({
        TableName: USERS,
        Key: { user_id: userId }
    }));

    // Check if cart exists
    const hasCart = user.Item && user.Item.cart;

    const tickets = allocateTicketsByTier(ticketInfo, amount, now, event_name);
    console.log(tickets);

    // Reserve the tickets (decrement available)
    await reserveTicket(ticketId, amount, tickets);

    if (!hasCart) {
        tickets.forEach((t, i) => {
            t.cart_ticket_id = String(i);
        });

        const now = Math.floor(Date.now() / 1000);
        await ddb.send(new UpdateCommand({
            TableName: USERS,
            Key: { user_id: userId },
            UpdateExpression: "SET cart = :cart",
            ExpressionAttributeValues: {
                ":cart": {
                    created_at: now,
                    cart_tickets: tickets
                }
            }
        }));
    } else {
        tickets.forEach((t, i) => {
            t.cart_ticket_id = String(i + user.Item.cart.cart_tickets.length);
        });
        // Append to the cart_tickets list
        await ddb.send(new UpdateCommand({
            TableName: USERS,
            Key: { user_id: userId },
            UpdateExpression: "SET cart.cart_tickets = list_append(cart.cart_tickets, :t)",
            ExpressionAttributeValues: {
                ":t": tickets
            }
        }));
    }
    // kick off a service that in 5 min calls clearCart
    setTimeout(() => {
        clearCart(userId);
    }, 5 * 60 * 1000);

    return { ok: true };
}

export async function removeFromCart(userId, cart_ticket_id) {
    const res = await ddb.send(new GetCommand({
        TableName: USERS,
        Key: { user_id: userId }
    }));
    const cart = res.Item?.cart;
    if (!cart) {
        throw new Error("Cart not found");
    }

    const idx = cart.cart_tickets.findIndex(t => t.cart_ticket_id === cart_ticket_id);
    if (idx === -1) {
        throw new Error("Ticket not found in cart");
    }
    const cart_ticket = cart.cart_tickets[idx];
    // Add the amount back to the ticket's available
    await releaseTicket(cart_ticket);

    cart.cart_tickets.splice(idx, 1);
    if (cart.cart_tickets.length === 0) {
        // Remove the cart object entirely
        await ddb.send(new UpdateCommand({
            TableName: USERS,
            Key: { user_id: userId },
            UpdateExpression: "REMOVE cart"
        }));
    } else {
        await ddb.send(new UpdateCommand({
            TableName: USERS,
            Key: { user_id: userId },
            UpdateExpression: "SET cart.cart_tickets = :tickets",
            ExpressionAttributeValues: {
                ":tickets": cart.cart_tickets
            }
        }));
    }
    return { ok: true };
}

// Pay for the user's cart: validate, charge, move to purchases, clear cart
export async function payCart(userId) {
    // 1. Fetch user
    const res = await ddb.send(new GetCommand({
        TableName: USERS,
        Key: { user_id: userId }
    }));
    const user = res.Item;
    if (!user) throw new Error('User not found');
    const cart = user.cart;
    const cart_tickets = cart.cart_tickets || [];
    if (!cart || !Array.isArray(cart_tickets) || cart_tickets.length === 0) {
        throw new Error('Cart is empty');
    }
    const now = Math.floor(Date.now() / 1000);
    // 2. Validate cart: not expired (5 minutes from when cart was created)
    if (cart.created_at < now - 5 * 60) {
        throw new Error('Cart expired');
    }
    let total = 0;
    for (const cart_ticket of cart_tickets) {
        const price = cart_ticket.tier.price ?? 0;
        total += price * cart_ticket.amount;
    }
    // 3. Check balance
    if ((user.wallet_balance ?? 0) < total) {
        //release tickets in cart using releaseTicket
        for (const cart_ticket of cart_tickets) {
            await releaseTicket(cart_ticket);
        }
        //delete cart
        await ddb.send(new UpdateCommand({
            TableName: USERS,
            Key: { user_id: userId },
            UpdateExpression: "REMOVE cart"
        }));
        throw new Error('Insufficient wallet balance');
    }
    // 4. Add to purchases
    const purchases = Array.isArray(user.purchases) ? [...user.purchases] : [];
    purchases.push(cart);
    // 5. Update user: decrement wallet, set purchases, remove cart
    await ddb.send(new UpdateCommand({
        TableName: USERS,
        Key: { user_id: userId },
        UpdateExpression: 'SET purchases = :p, wallet_balance = :w REMOVE cart',
        ExpressionAttributeValues: {
            ':p': purchases,
            ':w': user.wallet_balance - total
        }
    }));
    return { ok: true, total, purchases };
}

export async function clearCart(userId) {
    const res = await ddb.send(new GetCommand({
        TableName: USERS,
        Key: { user_id: userId }
    }));
    const cart = res.Item?.cart;
    if (!cart) {
        throw new Error("Cart not found");
    }
    const cart_tickets = cart.cart_tickets || [];
    // Release all reserved tickets
    for (const cart_ticket of cart_tickets) {
        await releaseTicket(cart_ticket);
    }
    // Remove the cart from the user
    await ddb.send(new UpdateCommand({
        TableName: USERS,
        Key: { user_id: userId },
        UpdateExpression: "REMOVE cart"
    }));
    return { ok: true };
}