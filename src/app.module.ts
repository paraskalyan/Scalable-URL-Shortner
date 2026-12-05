import { DynamicModule, Module, Type } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { Environment } from './config/environment';
import { httpLogger } from './infrastructure/observability/logger';

@Module({})
export class AppModule {
  static configure(env: Environment, imports: Type[] = []): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [() => env],
        }),
        LoggerModule.forRoot({ pinoHttp: httpLogger(env) }),
        ...imports,
      ],
    };
  }
}
