// HTL-35.3 role and ownership access matrix.
// NFR-SEC-03: every mounted route is called with no token and with each role.
// NFR-SEC-04: a booking reference or invoice number returns another customer's
// data to nobody. Profile reads follow the token subject.

import { ThrottlerGuard } from '@nestjs/throttler';
import type { TestApp } from './utils/app.js';
import { api, createTestApp } from './utils/app.js';
import { disconnectDatabase, prisma, resetDatabase } from './utils/db.js';
import {
  createAdmin,
  createCustomer,
  createReceptionist,
} from './utils/factories.js';

const ROLES = ['ADMIN', 'RECEPTIONIST', 'CUSTOMER'] as const;
type Role = (typeof ROLES)[number];
type Actor = Role | 'anonymous';

const ACTORS: Actor[] = ['anonymous', ...ROLES];

type Account = Awaited<ReturnType<typeof createAdmin>> & { password: string };
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

type Endpoint = {
  method: Method;
  path: string;
  body?: Record<string, unknown>;
  expect: Record<Actor, number>;
  notFound?: string;
};

const MISSING_REFERENCE = 'GS-000101-NONE1';
const MISSING_INVOICE = 'INV-0000-000000';
const OWNER_REFERENCE = 'GS-261126-OWN01';
const OTHER_REFERENCE = 'GS-261126-OWN02';
const OWNER_INVOICE = 'INV-2026-000001';
const OTHER_INVOICE = 'INV-2026-000002';

const everyone = (status: number): Record<Actor, number> => ({
  anonymous: status,
  ADMIN: status,
  RECEPTIONIST: status,
  CUSTOMER: status,
});

const allow = (
  roles: readonly Role[],
  granted: number,
): Record<Actor, number> => ({
  anonymous: 401,
  ADMIN: roles.includes('ADMIN') ? granted : 403,
  RECEPTIONIST: roles.includes('RECEPTIONIST') ? granted : 403,
  CUSTOMER: roles.includes('CUSTOMER') ? granted : 403,
});

const ENDPOINTS: Endpoint[] = [
  { method: 'GET', path: '/api/v1', expect: everyone(200) },
  { method: 'GET', path: '/api/v1/health', expect: everyone(200) },
  { method: 'GET', path: '/api/v1/ready', expect: everyone(200) },

  // Hotel settings are publicly readable.
  { method: 'GET', path: '/api/v1/settings', expect: everyone(200) },

  // Only Admin can update hotel settings with a valid payload.
  {
    method: 'PUT',
    path: '/api/v1/settings',
    body: {
      name: 'GrandStay Hotel',
      address: 'Dhaka, Bangladesh',
      phone: '+8801700000000',
      email: 'contact@grandstay.example',
      checkinTime: '14:00',
      checkoutTime: '12:00',
      timezone: 'Asia/Dhaka',
    },
    expect: allow(['ADMIN'], 200),
  },

  // Room categories are publicly readable.
  { method: 'GET', path: '/api/v1/categories', expect: everyone(200) },
  {
    method: 'GET',
    path: '/api/v1/categories/:id',
    expect: everyone(400),
  },
  {
    method: 'PATCH',
    path: '/api/v1/categories',
    body: {},
    expect: allow(['ADMIN'], 400),
  },
  // An empty create body fails the nightly-price rule before other fields.
  {
    method: 'POST',
    path: '/api/v1/categories',
    body: {},
    expect: allow(['ADMIN'], 422),
  },
  {
    method: 'DELETE',
    path: '/api/v1/categories/:id',
    expect: allow(['ADMIN'], 400),
  },

  // A search without dates fails validation. The route stays public.
  { method: 'GET', path: '/api/v1/availability', expect: everyone(400) },
  {
    method: 'POST',
    path: '/api/v1/auth/register',
    body: {},
    expect: everyone(400),
  },
  {
    method: 'POST',
    path: '/api/v1/auth/lock-status',
    body: {},
    expect: everyone(400),
  },
  {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: {},
    expect: everyone(400),
  },
  { method: 'POST', path: '/api/v1/auth/refresh', expect: everyone(401) },
  { method: 'POST', path: '/api/v1/auth/logout', expect: everyone(201) },
  {
    method: 'GET',
    path: '/api/v1/me',
    expect: { anonymous: 401, ADMIN: 200, RECEPTIONIST: 200, CUSTOMER: 200 },
  },
  {
    method: 'PATCH',
    path: '/api/v1/me',
    body: {},
    expect: { anonymous: 401, ADMIN: 400, RECEPTIONIST: 400, CUSTOMER: 400 },
  },
  {
    method: 'POST',
    path: '/api/v1/me/password',
    body: {},
    expect: allow(['ADMIN', 'RECEPTIONIST', 'CUSTOMER'], 400),
  },
  {
    method: 'GET',
    path: '/api/v1/admin/staff',
    expect: allow(['ADMIN'], 200),
  },
  {
    method: 'POST',
    path: '/api/v1/admin/staff',
    body: {},
    expect: allow(['ADMIN'], 400),
  },
  {
    method: 'PATCH',
    path: '/api/v1/admin/staff/:id',
    body: {},
    expect: allow(['ADMIN'], 400),
  },
  {
    method: 'POST',
    path: '/api/v1/admin/staff/:id/reset-password',
    body: {},
    expect: allow(['ADMIN'], 400),
  },
  {
    method: 'GET',
    path: '/api/v1/admin/customers',
    expect: allow(['ADMIN'], 200),
  },
  {
    method: 'PATCH',
    path: '/api/v1/admin/customers/:id',
    body: {},
    expect: allow(['ADMIN'], 400),
  },

  // Room management endpoints.
  {
    method: 'GET',
    path: '/api/v1/admin/rooms',
    expect: allow(['ADMIN'], 200),
  },
  {
    method: 'POST',
    path: '/api/v1/admin/rooms',
    body: {},
    expect: allow(['ADMIN'], 400),
  },
  {
    method: 'GET',
    path: '/api/v1/admin/rooms/:id',
    expect: allow(['ADMIN'], 404),
    notFound: 'Room not found',
  },
  {
    method: 'PATCH',
    path: '/api/v1/admin/rooms/:id',
    body: {},
    expect: allow(['ADMIN'], 404),
    notFound: 'Room not found',
  },
  {
    method: 'DELETE',
    path: '/api/v1/admin/rooms/:id',
    expect: allow(['ADMIN'], 404),
    notFound: 'Room not found',
  },
  {
    method: 'POST',
    path: '/api/v1/admin/rooms/:id/status',
    body: {},
    expect: allow(['ADMIN'], 400),
  },

  {
    method: 'GET',
    path: '/api/v1/admin/reservations',
    expect: allow(['ADMIN'], 501),
  },
  {
    method: 'GET',
    path: '/api/v1/admin/dashboard',
    expect: allow(['ADMIN'], 501),
  },
  {
    method: 'POST',
    path: '/api/v1/bookings/quote',
    body: {},
    expect: allow(['CUSTOMER'], 501),
  },
  {
    method: 'POST',
    path: '/api/v1/bookings',
    body: {},
    expect: allow(['CUSTOMER'], 501),
  },
  { method: 'GET', path: '/api/v1/bookings', expect: allow(['CUSTOMER'], 501) },
  {
    method: 'GET',
    path: '/api/v1/bookings/:reference',
    expect: allow(['ADMIN', 'RECEPTIONIST', 'CUSTOMER'], 404),
    notFound: 'Booking not found',
  },
  {
    method: 'GET',
    path: '/api/v1/bookings/:reference/confirmation.pdf',
    expect: allow(['ADMIN', 'RECEPTIONIST', 'CUSTOMER'], 404),
    notFound: 'Booking not found',
  },
  {
    method: 'POST',
    path: '/api/v1/bookings/:reference/cancel',
    expect: allow(['ADMIN', 'CUSTOMER'], 404),
    notFound: 'Booking not found',
  },
  {
    method: 'GET',
    path: '/api/v1/desk/bookings',
    expect: allow(['ADMIN', 'RECEPTIONIST'], 501),
  },
  {
    method: 'GET',
    path: '/api/v1/desk/arrivals',
    expect: allow(['ADMIN', 'RECEPTIONIST'], 501),
  },
  {
    method: 'GET',
    path: '/api/v1/desk/departures',
    expect: allow(['ADMIN', 'RECEPTIONIST'], 501),
  },
  {
    method: 'POST',
    path: '/api/v1/desk/bookings/:reference/check-in',
    expect: allow(['ADMIN', 'RECEPTIONIST'], 501),
  },
  {
    method: 'POST',
    path: '/api/v1/desk/bookings/:reference/check-out',
    expect: allow(['ADMIN', 'RECEPTIONIST'], 501),
  },
  {
    method: 'GET',
    path: '/api/v1/invoices/:number.pdf',
    expect: allow(['ADMIN', 'RECEPTIONIST', 'CUSTOMER'], 404),
    notFound: 'Invoice not found',
  },
];

const MATRIX = ENDPOINTS.flatMap((endpoint) =>
  ACTORS.map((actor) => ({
    ...endpoint,
    actor,
    status: endpoint.expect[actor],
  })),
);

type ObjectRoute = {
  label: string;
  method: Method;
  ownerUrl: string;
  otherUrl: string;
  readers: readonly Role[];
  denial: string;
};

describe('Role and ownership access matrix', () => {
  let app: TestApp;
  let users: Record<Role, Account>;
  let otherCustomer: Account;
  let tokens: Record<Role, string>;
  let otherToken: string;

  beforeAll(async () => {
    app = await createTestApp((builder) =>
      builder
        .overrideGuard(ThrottlerGuard)
        .useValue({ canActivate: () => true }),
    );

    await resetDatabase();

    // Creates the initial hotel settings record for public settings tests.
    await prisma.hotelSettings.create({
      data: {
        id: 1,
        name: 'GrandStay Hotel',
        address: 'Dhaka, Bangladesh',
        phone: '+8801700000000',
        email: 'contact@grandstay.example',
        checkinTime: new Date('1970-01-01T14:00:00.000Z'),
        checkoutTime: new Date('1970-01-01T12:00:00.000Z'),
        timezone: 'Asia/Dhaka',
      },
    });

    const [admin, receptionist, customer, stranger] = await Promise.all([
      createAdmin(),
      createReceptionist(),
      createCustomer(),
      createCustomer(),
    ]);

    users = { ADMIN: admin, RECEPTIONIST: receptionist, CUSTOMER: customer };
    otherCustomer = stranger;

    await seedOwnedRecords(customer, stranger, admin.id);

    tokens = {
      ADMIN: await accessToken(admin.email, admin.password),
      RECEPTIONIST: await accessToken(
        receptionist.email,
        receptionist.password,
      ),
      CUSTOMER: await accessToken(customer.email, customer.password),
    };

    otherToken = await accessToken(stranger.email, stranger.password);
  });

  afterAll(async () => {
    await app.close();
    await disconnectDatabase();
  });

  describe('NFR-SEC-03 every endpoint and role', () => {
    it('covers every mounted route', () => {
      const expected = ENDPOINTS.map(({ method, path }) => ({
        method,
        path,
      })).sort(byRoute);

      expect(mountedRoutes(app)).toEqual(expected);
    });

    it.each(MATRIX)(
      '$method $path as $actor returns $status',
      async ({ method, path, body, actor, status, notFound }) => {
        const response = await call(actor, method, concreteUrl(path), body);

        expect(response.status).toBe(status);
        expectNoSecret(response.body);

        expectAccountManagementBody(
          method,
          path,
          actor,
          status,
          response.body,
          users,
        );

        if (path === '/api/v1/auth/refresh') {
          expect(response.body.message).toBe('Invalid refresh token');
        } else if (status === 401) {
          expect(response.body.message).toBe('Unauthorized');
        }

        if (status === 403) expect(response.body.message).toBe('Forbidden');
        if (status === 404) expect(response.body.message).toBe(notFound);

        if (path === '/api/v1' && status === 200) {
          expect(response.text).toBe('Hello World!');
        }

        if (path === '/api/v1/auth/logout' && status === 201) {
          expect(response.body.message).toBe('Logged out successfully');
        }

        if (path === '/api/v1/me' && status === 200 && actor !== 'anonymous') {
          expectOwnProfile(response.body, users[actor]);

          const payload = JSON.stringify(response.body);
          expect(payload).not.toContain(otherCustomer.email);

          for (const role of ROLES) {
            if (role !== actor) {
              expect(payload).not.toContain(users[role].email);
            }
          }
        }
      },
    );
  });

  describe('NFR-SEC-04 object access', () => {
    it.each(ROLES)(
      '%s keeps their own profile when the query names someone else',
      async (role) => {
        const response = await call(
          ('' + role) as Role,
          'GET',
          '/api/v1/me',
          undefined,
          {
            id: otherCustomer.id.toString(),
          },
        );

        expect(response.status).toBe(200);
        expectOwnProfile(response.body, users[role]);
        expectNoPerson(response.body, otherCustomer);
      },
    );

    it.each(ACTORS)(
      '%s cannot open another user by putting their id in the profile path',
      async (actor) => {
        const response = await call(
          actor,
          'GET',
          `/api/v1/me/${otherCustomer.id.toString()}`,
        );

        expect(response.status).toBe(404);
        expectNoPerson(response.body, otherCustomer);
      },
    );

    it.each([
      {
        label: 'booking detail',
        method: 'GET' as const,
        ownerUrl: `/api/v1/bookings/${OWNER_REFERENCE}`,
        otherUrl: `/api/v1/bookings/${OTHER_REFERENCE}`,
        readers: ['ADMIN', 'RECEPTIONIST'] as const,
        denial: 'Booking not found',
      },
      {
        label: 'confirmation',
        method: 'GET' as const,
        ownerUrl: `/api/v1/bookings/${OWNER_REFERENCE}/confirmation.pdf`,
        otherUrl: `/api/v1/bookings/${OTHER_REFERENCE}/confirmation.pdf`,
        readers: ['ADMIN', 'RECEPTIONIST'] as const,
        denial: 'Booking not found',
      },
      {
        label: 'cancel',
        method: 'POST' as const,
        ownerUrl: `/api/v1/bookings/${OWNER_REFERENCE}/cancel`,
        otherUrl: `/api/v1/bookings/${OTHER_REFERENCE}/cancel`,
        readers: ['ADMIN'] as const,
        denial: 'Booking not found',
      },
      {
        label: 'invoice',
        method: 'GET' as const,
        ownerUrl: `/api/v1/invoices/${OWNER_INVOICE}.pdf`,
        otherUrl: `/api/v1/invoices/${OTHER_INVOICE}.pdf`,
        readers: ['ADMIN', 'RECEPTIONIST'] as const,
        denial: 'Invoice not found',
      },
    ] satisfies ObjectRoute[])(
      '$label returns the owner and staff, and hides it from the other customer',
      async (route) => {
        const successStatus = route.label === 'confirmation' ? 200 : 501;

        const strangerDenied = await callAs(
          otherToken,
          route.method,
          route.ownerUrl,
        );

        expect(strangerDenied.status).toBe(404);
        expect(strangerDenied.body.message).toBe(route.denial);
        expectNoPerson(strangerDenied.body, users.CUSTOMER);

        const ownerDenied = await call(
          'CUSTOMER',
          route.method,
          route.otherUrl,
        );

        expect(ownerDenied.status).toBe(404);
        expect(ownerDenied.body.message).toBe(route.denial);
        expectNoPerson(ownerDenied.body, otherCustomer);

        const ownerAllowed = await call(
          'CUSTOMER',
          route.method,
          route.ownerUrl,
        );

        expect(ownerAllowed.status).toBe(successStatus);
        expectNoPerson(ownerAllowed.body, otherCustomer);

        const anonymous = await call('anonymous', route.method, route.ownerUrl);

        expect(anonymous.status).toBe(401);
        expectNoPerson(anonymous.body, users.CUSTOMER);

        for (const role of ['ADMIN', 'RECEPTIONIST'] as const) {
          const response = await call(role, route.method, route.ownerUrl);

          expect(response.status).toBe(
            route.readers.some((reader) => reader === role)
              ? successStatus
              : 403,
          );

          expectNoPerson(response.body, users.CUSTOMER);
          expectNoPerson(response.body, otherCustomer);
        }
      },
    );
  });

  it('allows Admin to manage staff and customer accounts through the API', async () => {
    const createdStaff = await call('ADMIN', 'POST', '/api/v1/admin/staff', {
      fullName: 'Access Matrix Receptionist',
      email: 'access-matrix.receptionist@example.com',
      mobile: '01711110000',
      password: 'Temporary@123',
    });

    expect(createdStaff.status).toBe(201);
    expectNoSecret(createdStaff.body);

    expect(createdStaff.body).toMatchObject({
      fullName: 'Access Matrix Receptionist',
      email: 'access-matrix.receptionist@example.com',
      role: 'RECEPTIONIST',
      isActive: true,
      mustResetPw: true,
    });

    const staffId = createdStaff.body.id as string;

    const updatedStaff = await call(
      'ADMIN',
      'PATCH',
      `/api/v1/admin/staff/${staffId}`,
      { fullName: 'Updated Access Matrix Receptionist' },
    );

    expect(updatedStaff.status).toBe(200);
    expect(updatedStaff.body).toMatchObject({
      id: staffId,
      fullName: 'Updated Access Matrix Receptionist',
      role: 'RECEPTIONIST',
    });

    const resetStaffPassword = await call(
      'ADMIN',
      'POST',
      `/api/v1/admin/staff/${staffId}/reset-password`,
      { password: 'Replacement@123' },
    );

    expect(resetStaffPassword.status).toBe(201);
    expect(resetStaffPassword.body).toMatchObject({
      id: staffId,
      mustResetPw: true,
    });

    expectNoSecret(resetStaffPassword.body);

    const updatedCustomer = await call(
      'ADMIN',
      'PATCH',
      `/api/v1/admin/customers/${users.CUSTOMER.id.toString()}`,
      { isActive: false },
    );

    expect(updatedCustomer.status).toBe(200);
    expect(updatedCustomer.body).toMatchObject({
      id: users.CUSTOMER.id.toString(),
      role: 'CUSTOMER',
      isActive: false,
    });
  });

  async function accessToken(email: string, password: string): Promise<string> {
    const response = await api(app)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    return response.body.accessToken as string;
  }

  function call(
    actor: Actor,
    method: Method,
    path: string,
    body?: Record<string, unknown>,
    query?: Record<string, string>,
  ) {
    const token = actor === 'anonymous' ? undefined : tokens[actor];
    return callAs(token, method, path, body, query);
  }

  function callAs(
    token: string | undefined,
    method: Method,
    path: string,
    body?: Record<string, unknown>,
    query?: Record<string, string>,
  ) {
    const request =
      api(app)[
        method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete'
      ](path);

    if (token) request.set('Authorization', `Bearer ${token}`);
    if (query) request.query(query);
    if (body) request.send(body);

    return request;
  }
});

function expectAccountManagementBody(
  method: Method,
  path: string,
  actor: Actor,
  status: number,
  body: unknown,
  accounts: Record<Role, Account>,
): void {
  if (actor !== 'ADMIN' || status === 401 || status === 403) return;

  if (method === 'GET' && path === '/api/v1/admin/staff' && status === 200) {
    const emails = accountEmails(body, 'staff');

    expect(emails).toEqual(
      expect.arrayContaining([
        accounts.ADMIN.email,
        accounts.RECEPTIONIST.email,
      ]),
    );

    expect(emails).not.toContain(accounts.CUSTOMER.email);
    return;
  }

  if (
    method === 'GET' &&
    path === '/api/v1/admin/customers' &&
    status === 200
  ) {
    const emails = accountEmails(body, 'customers');

    expect(emails).toContain(accounts.CUSTOMER.email);
    expect(emails).not.toContain(accounts.ADMIN.email);
    expect(emails).not.toContain(accounts.RECEPTIONIST.email);
    return;
  }

  if (method === 'POST' && path === '/api/v1/admin/staff' && status === 400) {
    expect(validationMessages(body)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('fullName'),
        expect.stringContaining('email'),
        expect.stringContaining('mobile'),
        expect.stringContaining('password'),
      ]),
    );
    return;
  }

  if (method === 'PATCH' && status === 400 && path.endsWith('/:id')) {
    expect(body).toMatchObject({
      statusCode: 400,
      message: 'No changes were provided',
    });
    return;
  }

  if (method === 'POST' && status === 400 && path.endsWith('/reset-password')) {
    expect(validationMessages(body)).toEqual(
      expect.arrayContaining([expect.stringContaining('password')]),
    );
  }
}

function accountEmails(body: unknown, key: 'staff' | 'customers'): string[] {
  expect(body).toEqual(
    expect.objectContaining({
      [key]: expect.any(Array),
      summary: expect.objectContaining({ total: expect.any(Number) }),
    }),
  );

  const records = (body as Record<string, { email?: string }[]>)[key];
  return records.map((account) => account.email ?? '');
}

function validationMessages(body: unknown): string[] {
  expect(body).toMatchObject({ statusCode: 400 });

  const message = (body as { message?: unknown }).message;
  expect(Array.isArray(message)).toBe(true);

  return message as string[];
}

function concreteUrl(path: string): string {
  return path
    .replace(':id', '99999')
    .replace(':reference', MISSING_REFERENCE)
    .replace(':number.pdf', `${MISSING_INVOICE}.pdf`);
}

async function seedOwnedRecords(
  owner: Account,
  stranger: Account,
  issuedById: bigint,
): Promise<void> {
  const category = await prisma.roomCategory.create({
    data: { name: 'Access Matrix', nightlyPrice: '4000.00', capacity: 2 },
  });

  const [roomA, roomB] = await Promise.all([
    prisma.room.create({
      data: { number: '901', categoryId: category.id, floor: 9 },
    }),
    prisma.room.create({
      data: { number: '902', categoryId: category.id, floor: 9 },
    }),
  ]);

  await Promise.all([
    createStay(owner, roomA.id, OWNER_REFERENCE, OWNER_INVOICE, issuedById),
    createStay(stranger, roomB.id, OTHER_REFERENCE, OTHER_INVOICE, issuedById),
  ]);
}

function createStay(
  guest: Account,
  roomId: number,
  reference: string,
  invoiceNumber: string,
  issuedById: bigint,
) {
  return prisma.booking.create({
    data: {
      reference,
      customerId: guest.id,
      roomId,
      checkIn: new Date('2026-12-01T12:00:00.000Z'),
      checkOut: new Date('2026-12-02T12:00:00.000Z'),
      guests: 1,
      leadGuestName: guest.fullName,
      leadGuestMobile: guest.mobile ?? '01700000000',
      nightlyPrice: '4000.00',
      totalAmount: '4000.00',
      payment: {
        create: {
          amount: '4000.00',
          cardLast4: '4242',
        },
      },
      invoice: {
        create: {
          number: invoiceNumber,
          totalAmount: '4000.00',
          paidAmount: '4000.00',
          issuedById,
        },
      },
    },
  });
}

function expectOwnProfile(body: unknown, user: Account): void {
  expect(body).toMatchObject({
    id: user.id.toString(),
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    mustResetPw: false,
  });

  expectNoSecret(body);
}

function expectNoPerson(body: unknown, person: Account): void {
  const text = JSON.stringify(body);

  expect(text).not.toContain(person.email);
  expect(text).not.toContain(person.fullName);

  const mobile = person.mobile?.trim();
  if (mobile) expect(text).not.toContain(mobile);
}

function expectNoSecret(body: unknown): void {
  expect(JSON.stringify(body)).not.toMatch(
    /passwordHash|password_hash|\$argon2|\$2[aby]\$/i,
  );
}

type RouteLayer = {
  route?: { path: string; methods: Record<string, boolean> };
  handle?: { stack?: RouteLayer[] };
};

function mountedRoutes(app: TestApp): { method: string; path: string }[] {
  const expressApp = app.getHttpAdapter().getInstance() as {
    router?: { stack: RouteLayer[] };
  };

  const found: { method: string; path: string }[] = [];

  const visit = (stack: RouteLayer[], prefix: string) => {
    for (const layer of stack) {
      if (layer.route?.path && !layer.route.path.includes('*')) {
        const path = normalizePath(prefix + layer.route.path);

        for (const [method, enabled] of Object.entries(layer.route.methods)) {
          if (enabled && method !== 'head' && !method.startsWith('_')) {
            found.push({ method: method.toUpperCase(), path });
          }
        }

        continue;
      }

      const nested = layer.handle?.stack;
      if (nested) visit(nested, prefix);
    }
  };

  visit(expressApp.router?.stack ?? [], '');
  return found.sort(byRoute);
}

function byRoute(
  a: { method: string; path: string },
  b: { method: string; path: string },
): number {
  return a.path.localeCompare(b.path) || a.method.localeCompare(b.method);
}

function normalizePath(path: string): string {
  const collapsed = path.replace(/\/{2,}/g, '/');

  if (collapsed.length > 1 && collapsed.endsWith('/')) {
    return collapsed.slice(0, -1);
  }

  return collapsed || '/';
}
