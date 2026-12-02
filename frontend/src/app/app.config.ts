import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideEnvironmentNgxMask, provideNgxMask } from 'ngx-mask';

import { routeConfig } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routeConfig),
    provideHttpClient(),
    provideEnvironmentNgxMask(),
    provideNgxMask(),
  ],
};
