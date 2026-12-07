import { jest } from '@jest/globals';
import { NotImplementedException } from '@nestjs/common';

jest.unstable_mockModule('@prisma/client', () => ({
  UserRole: {
    ADMIN: 'ADMIN',
    RECEPTIONIST: 'RECEPTIONIST',
    CUSTOMER: 'CUSTOMER',
  },
}));

const { AdminRoomsController, AdminReportsController } = await import(
  './admin.controller.js'
);

const rooms = new AdminRoomsController();
const reports = new AdminReportsController();

const stubs: Array<[string, () => unknown]> = [
  ['listRooms', () => rooms.listRooms({})],
  ['getRoom', () => rooms.getRoom('1')],
  ['createRoom', () => rooms.createRoom({})],
  ['updateRoom', () => rooms.updateRoom('1', {})],
  ['deleteRoom', () => rooms.deleteRoom('1')],
  ['updateRoomStatus', () => rooms.updateRoomStatus('1', {})],
  ['getReservations', () => reports.getReservations({})],
  ['getDashboard', () => reports.getDashboard({})],
];

describe('admin controllers (skeleton endpoints)', () => {
  it.each(stubs)('%s is not implemented yet', (_name, call) => {
    expect(call).toThrow(NotImplementedException);
  });
});
