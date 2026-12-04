import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { LoginEventsReport, MonitoringOverview } from '../models';

/** Panel de monitoreo del Admin: salud del backend y actividad del login (Keycloak). */
@Injectable({ providedIn: 'root' })
export class MonitoringService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/monitoring`;

  overview() {
    return this.http.get<MonitoringOverview>(`${this.base}/overview`);
  }

  loginEvents(days = 7, max = 1000) {
    const params = new HttpParams().set('days', days).set('max', max);
    return this.http.get<LoginEventsReport>(`${this.base}/login-events`, { params });
  }
}
