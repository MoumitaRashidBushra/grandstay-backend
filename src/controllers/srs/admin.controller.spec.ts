import { jest } from '@jest/globals';
import { NotImplementedException } from '@nestjs/common';

jest.unstable_mockModule('@prisma/client', () => ({
  PrismaClient: class PrismaClient {},
  Prisma: { JsonNull: null },
  BookingStatus: {
    CONFIRMED: 'CONFIRMED',
    CHECKED_IN: 'CHECKED_IN',
    CHECKED_OUT: 'CHECKED_OUT',
    CANCELLED: 'CANCELLED',
    NO_SHOW: 'NO_SHOW',
  },
  RoomStatus: {
    AVAILABLE: 'AVAILABLE',
    MAINTENANCE: 'MAINTENANCE',
    RETIRED: 'RETIRED',
  },
  UserRole: {
    ADMIN: 'ADMIN',
    RECEPTIONIST: 'RECEPTIONIST',
    CUSTOMER: 'CUSTOMER',
  },
}));

const { AdminRoomsController, AdminReportsController } =
  await import('./admin.controller.js');

describe('AdminRoomsController', () => {
  let roomsService: {
    list: ReturnType<typeof jest.fn>;
    getById: ReturnType<typeof jest.fn>;
    create: ReturnType<typeof jest.fn>;
    update: ReturnType<typeof jest.fn>;
    delete: ReturnType<typeof jest.fn>;
    updateStatus: ReturnType<typeof jest.fn>;
  };

  let rooms: InstanceType<typeof AdminRoomsController>;

  beforeEach(() => {
    jest.clearAllMocks();

    roomsService = {
      list: jest.fn(),
      getById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      updateStatus: jest.fn(),
    };

    rooms = new AdminRoomsController(roomsService as never);
  });

  it('lists rooms through the service', async () => {
    const query = { status: 'AVAILABLE' };

    await rooms.listRooms(query as never);

    expect(roomsService.list).toHaveBeenCalledWith(query);
  });

  it('gets a room by ID through the service', async () => {
    await rooms.getRoom('1');

    expect(roomsService.getById).toHaveBeenCalledWith('1');
  });

  it('creates a room through the service', async () => {
    const dto = { number: '101', categoryId: 1, floor: 1 };
    const request = { user: { sub: '10' } };

    await rooms.createRoom(dto as never, request as never);

    expect(roomsService.create).toHaveBeenCalledWith(dto, '10');
  });

  it('updates a room through the service', async () => {
    const dto = { floor: 2 };
    const request = { user: { sub: '10' } };

    await rooms.updateRoom('1', dto, request as never);

    expect(roomsService.update).toHaveBeenCalledWith('1', dto, '10');
  });

  it('deletes a room through the service', async () => {
    const request = { user: { sub: '10' } };

    await rooms.deleteRoom('1', request as never);

    expect(roomsService.delete).toHaveBeenCalledWith('1', '10');
  });

  it('changes room status through the service', async () => {
    const dto = { status: 'MAINTENANCE', statusNote: 'Repair' };
    const request = { user: { sub: '10' } };

    await rooms.updateRoomStatus('1', dto as never, request as never);

    expect(roomsService.updateStatus).toHaveBeenCalledWith(
      '1',
      'MAINTENANCE',
      'Repair',
      '10',
    );
  });
});

describe('AdminReportsController', () => {
  const reports = new AdminReportsController();

  it('keeps reservation filters unimplemented', () => {
    expect(() => reports.getReservations({})).toThrow(NotImplementedException);
  });

  it('keeps dashboard unimplemented', () => {
    expect(() => reports.getDashboard({})).toThrow(NotImplementedException);
  });
});
