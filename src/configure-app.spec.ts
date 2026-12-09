import { jest } from '@jest/globals';
import { configureApp } from './configure-app.js';

describe('configureApp', () => {
  it('enables cookies, validation, and the /api/v1 prefix', () => {
    const app = {
      use: jest.fn(),
      useGlobalPipes: jest.fn(),
      setGlobalPrefix: jest.fn(),
    };

    configureApp(app as never);

    expect(app.use).toHaveBeenCalledTimes(1);
    expect(app.useGlobalPipes).toHaveBeenCalledTimes(1);
    expect(app.setGlobalPrefix).toHaveBeenCalledWith('api/v1');
  });
});
