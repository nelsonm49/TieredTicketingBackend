# Tiered Ticketing System Backend

This is the backend for the Tiered Ticketing System. It is built with Node.js, Express, and DynamoDB.

## Features
- User management
- Cart and ticket reservation
- Tiered ticket pricing and inventory
- Purchase and wallet management
- API endpoints for frontend integration

**Strict FIFO request queue for fairness**
## FIFO Queue Middleware

This backend uses an in-memory FIFO (First-In-First-Out) queue to ensure strict ordering and fairness for all mutating API requests (POST, PUT, PATCH, DELETE). Only one mutating request is processed at a time; others are queued and handled in order of arrival. This prevents race conditions and ensures fair access to limited ticket inventory.

- Read-only requests (GET) are not queued and are handled immediately.
- The queue is implemented in `app.js` and is active by default.

**Note:** Background jobs (such as cart expiration via setTimeout) are not managed by the FIFO queue and is executed immediately. Only HTTP requests are ordered.

## Setup
1. Clone the repository.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Configure your `.env` file with DynamoDB table names and AWS credentials.
4. Start the server:
   ```bash
   npm start
   ```
   Or Dev server:
   ```bash
   npm run dev
   ```

## Environment Variables
- `PORT` - Port service will run on
- `DYNAMO_USERS_TABLE` - DynamoDB table for users
- `DYNAMO_TICKETS_TABLE` - DynamoDB table for tickets
- `AWS_ACCESS_KEY_ID` - Aws access key id
- `AWS_SECRET_ACCESS_KEY` - Aws secret access key
- `AWS_REGION` - Aws region

## API Endpoints
- `GET /users` - Get user info
- `GET /users/fetchCart` - Get user cart
- `POST /users/addToCart` - Add ticket(s) to cart
- `POST /users/removeFromCart` - Remove ticket from cart
- `POST /users/payCart` - Pay for cart
- `POST /users/clearCart` - Clear all items from user cart
- `GET /tickets` - List tickets
- `GET /tickets/:id` - Get ticket details

## Project Structure
- `src/routes/` - Express route handlers
- `src/services/` - Business logic
- `src/aws/` - DynamoDB setup
- `app.js` - Main server file

## Public access:
- http://13.59.194.9/health