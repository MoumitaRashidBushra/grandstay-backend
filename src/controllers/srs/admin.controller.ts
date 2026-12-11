import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  NotImplementedException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';

import { Roles } from '../../auth/decorators/roles.decorator.js';
import type { AuthenticatedRequest } from '../../auth/guards/jwt-auth.guard.js';
import {
  CreateRoomDto,
  ListRoomsQueryDto,
  UpdateRoomDto,
  UpdateRoomStatusDto,
} from '../../dto/room.dto.js';
import { RoomsService } from '../../services/rooms/rooms.service.js';

@Controller('admin/rooms')
@Roles(UserRole.ADMIN)
export class AdminRoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  listRooms(@Query() query: ListRoomsQueryDto) {
    return this.roomsService.list(query);
  }

  @Get(':id')
  getRoom(@Param('id') id: string) {
    return this.roomsService.getById(id);
  }

  @Post()
  createRoom(
    @Body() body: CreateRoomDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.roomsService.create(body, request.user.sub);
  }

  @Patch(':id')
  updateRoom(
    @Param('id') id: string,
    @Body() body: UpdateRoomDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.roomsService.update(id, body, request.user.sub);
  }

  @Delete(':id')
  deleteRoom(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.roomsService.delete(id, request.user.sub);
  }

  @Post(':id/status')
  updateRoomStatus(
    @Param('id') id: string,
    @Body() body: UpdateRoomStatusDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.roomsService.updateStatus(
      id,
      body.status,
      body.statusNote,
      request.user.sub,
    );
  }
}

@Controller('admin')
@Roles(UserRole.ADMIN)
export class AdminReportsController {
  @Get('reservations')
  getReservations(@Query() _query: unknown): never {
    throw new NotImplementedException('Admin reservation filters are not implemented yet');
  }

  @Get('dashboard')
  getDashboard(@Query() _query: unknown): never {
    throw new NotImplementedException('Admin dashboard is not implemented yet');
  }
}
