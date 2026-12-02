import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { SystemConfig } from '../models/settings.model';

@Injectable({ providedIn: 'root' })
export class SystemConfigService {
  private http = inject(HttpClient);
  private readonly apiUrl = '/api/system/config';

  getConfig(): Observable<SystemConfig> {
    return this.http.get<SystemConfig>(this.apiUrl);
  }
}
