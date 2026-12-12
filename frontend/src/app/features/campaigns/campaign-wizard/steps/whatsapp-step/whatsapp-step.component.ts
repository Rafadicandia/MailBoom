import { Component, Input, Output, EventEmitter, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { WhatsappTemplateSelectorComponent } from '../../../../../features/whatsapp/whatsapp-template-selector/whatsapp-template-selector.component';
import { WhatsappParameterConfigComponent } from '../../../../../features/whatsapp/whatsapp-parameter-config/whatsapp-parameter-config.component';
import { WhatsappPreviewComponent } from '../../../../../features/whatsapp/whatsapp-preview/whatsapp-preview.component';
import { WhatsappTemplateCreateComponent } from './whatsapp-template-create.component';
import { AdminService } from '../../../../../core/services/admin.service';
import { AuthService } from '../../../../../core/services/auth.service';
import { TemplateInfo, TemplateParameter, CreateTemplateRequest, UpdateTemplateRequest } from '../../../../../core/models/whatsapp.model';
import { Observable, tap, catchError, throwError } from 'rxjs';

@Component({
  selector: 'app-whatsapp-step',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    WhatsappTemplateSelectorComponent,
    WhatsappParameterConfigComponent,
    WhatsappPreviewComponent,
    WhatsappTemplateCreateComponent
  ],
  templateUrl: './whatsapp-step.component.html',
  styleUrl: './whatsapp-step.component.scss'
})
export class WhatsappStepComponent implements OnInit {
  @Input() campaignType: string = 'email';
  @Output() stepComplete = new EventEmitter<{ valid: boolean; data: any }>();
  @Output() stepChange = new EventEmitter<number>();

  private adminService = inject(AdminService);
  private authService = inject(AuthService);

  selectedTemplate = signal<TemplateInfo | null>(null);
  templateParameters = signal<TemplateParameter[]>([]);
  phoneNumber = signal<string>('');
  languageCode = signal<string>('es');
  isLoading = signal(false);
  errorMessage = signal<string | null>(null);
  successMessage = signal<string | null>(null);

  // Estado del flujo
  currentStep = signal<'select' | 'configure' | 'preview'>('select');
  
  // Control de creación de plantilla
  showTemplateCreate = signal(false);
  
  // Lista de plantillas reales del backend
  availableTemplates = signal<TemplateInfo[]>([]);
  templatesLoading = signal(false);

  constructor() {}

  ngOnInit(): void {
    this.loadTemplates();
  }

  // ========== TEMPLATE MANAGEMENT (Endpoints de WhatsApp) ==========

  loadTemplates(): void {
    const userId = this.authService.currentUser()?.id;
    if (!userId) {
      this.errorMessage.set('Usuario no autenticado');
      return;
    }
    this.templatesLoading.set(true);
    this.adminService.getTemplates(userId).subscribe({
      next: (templates: TemplateInfo[]) => {
        this.availableTemplates.set(templates);
        this.templatesLoading.set(false);
      },
      error: (err: any) => {
        console.error('Error cargando plantillas:', err);
        this.templatesLoading.set(false);
        this.errorMessage.set('Error al cargar plantillas: ' + (err.error?.message || err.message));
      }
    });
  }

  createTemplate(data: CreateTemplateRequest): void {
    const userId = this.authService.currentUser()?.id;
    if (!userId) {
      this.errorMessage.set('Usuario no autenticado');
      return;
    }
    const request: CreateTemplateRequest = {
      ...data,
      ownerId: userId
    };
    this.isLoading.set(true);
    this.adminService.createTemplate(request).subscribe({
      next: (response: any) => {
        const newTemplate: TemplateInfo = {
          name: response.name,
          language: response.language,
          category: response.category,
          components: response.components,
          status: response.status as 'approved' | 'pending' | 'rejected'
        };
        this.availableTemplates.update(list => [...list, newTemplate]);
        this.selectedTemplate.set(newTemplate);
        this.languageCode.set(response.language);
        this.currentStep.set('configure');
        this.showTemplateCreate.set(false);
        this.successMessage.set('Plantilla creada exitosamente');
        this.isLoading.set(false);
      },
      error: (err: any) => {
        this.errorMessage.set('Error al crear plantilla: ' + (err.error?.message || err.message));
        this.isLoading.set(false);
      }
    });
  }

  updateTemplate(templateId: string, data: UpdateTemplateRequest): void {
    const userId = this.authService.currentUser()?.id;
    if (!userId) {
      this.errorMessage.set('Usuario no autenticado');
      return;
    }
    const request: UpdateTemplateRequest = {
      ...data,
      ownerId: userId
    };
    this.isLoading.set(true);
    this.adminService.updateTemplate(templateId, request).subscribe({
      next: () => {
        this.availableTemplates.update(list => list.map(t => 
          t.name === data.name ? { ...t, name: data.name, category: data.category, language: data.language, components: data.components } : t
        ));
        this.successMessage.set('Plantilla actualizada exitosamente');
        this.isLoading.set(false);
      },
      error: (err: any) => {
        this.errorMessage.set('Error al actualizar plantilla: ' + (err.error?.message || err.message));
        this.isLoading.set(false);
      }
    });
  }

  deleteTemplate(templateId: string): void {
    if (!confirm('¿Estás seguro de eliminar esta plantilla de WhatsApp?')) return;
    this.adminService.deleteTemplate(templateId).subscribe({
      next: () => {
        this.availableTemplates.update(list => list.filter(t => t.name !== templateId));
        if (this.selectedTemplate()?.name === templateId) {
          this.selectedTemplate.set(null);
          this.currentStep.set('select');
        }
        this.successMessage.set('Plantilla eliminada exitosamente');
      },
      error: (err: any) => {
        this.errorMessage.set('Error al eliminar plantilla: ' + (err.error?.message || err.message));
      }
    });
  }

  editTemplate(template: TemplateInfo): void {
    this.selectedTemplate.set(template);
    this.languageCode.set(template.language);
    this.currentStep.set('configure');
    this.successMessage.set('Plantilla cargada para edición');
  }

  // ========== FLUJO DE CAMPAÑA ==========

  onTemplateSelected(data: { templateName: string; languageCode: string }): void {
    this.languageCode.set(data.languageCode);
    this.isLoading.set(true);
    this.errorMessage.set(null);

    // Buscar la plantilla real en la lista disponible
    const template = this.availableTemplates().find(t => t.name === data.templateName);
    if (template) {
      this.selectedTemplate.set(template);
      this.currentStep.set('configure');
      this.isLoading.set(false);
    } else {
      // Fallback: cargar por nombre desde el backend
      this.adminService.getTemplateByName(data.templateName).subscribe({
        next: (template: TemplateInfo) => {
          this.selectedTemplate.set(template);
          this.currentStep.set('configure');
          this.isLoading.set(false);
        },
        error: (err: any) => {
          this.errorMessage.set('Error al cargar plantilla: ' + (err.error?.message || err.message));
          this.isLoading.set(false);
        }
      });
    }
  }

  onLanguageChanged(languageCode: string): void {
    this.languageCode.set(languageCode);
    if (this.selectedTemplate()) {
      this.onTemplateSelected({
        templateName: this.selectedTemplate()!.name,
        languageCode
      });
    }
  }

  onParametersChanged(parameters: TemplateParameter[]): void {
    this.templateParameters.set(parameters);
  }

  onPhoneNumberChange(phone: string): void {
    this.phoneNumber.set(phone);
  }

  onPreviewComplete(): void {
    this.validateAndComplete();
  }

  onEditTemplate(): void {
    this.currentStep.set('select');
  }

  validateAndComplete(): void {
    if (!this.selectedTemplate()) {
      this.errorMessage.set('Por favor seleccione una plantilla');
      return;
    }

    if (!this.phoneNumber()) {
      this.errorMessage.set('Por favor ingrese un número de teléfono');
      return;
    }

    // Validar parámetros requeridos
    const requiredParams = this.extractRequiredParams();
    const hasAllParams = requiredParams.every((_, index) => {
      const param = this.templateParameters()[index];
      return param && this.isParameterValid(param);
    });

    if (!hasAllParams && requiredParams.length > 0) {
      this.errorMessage.set('Por favor complete todos los parámetros requeridos');
      return;
    }

    this.errorMessage.set(null);
    this.successMessage.set('Configuración completada exitosamente');

    const stepData = {
      campaignType: 'whatsapp' as const,
      templateName: this.selectedTemplate()!.name,
      languageCode: this.languageCode(),
      phoneNumber: this.phoneNumber(),
      parameters: this.templateParameters(),
      template: this.selectedTemplate()
    };

    this.stepComplete.emit({
      valid: true,
      data: stepData
    });
  }

  goToNextStep(): void {
    if (this.currentStep() === 'select' && this.selectedTemplate()) {
      this.currentStep.set('configure');
    } else if (this.currentStep() === 'configure') {
      this.currentStep.set('preview');
      this.validateAndComplete();
    } else if (this.currentStep() === 'preview') {
      this.validateAndComplete();
    }
  }

  goToPreviousStep(): void {
    if (this.currentStep() === 'preview') {
      this.currentStep.set('configure');
    } else if (this.currentStep() === 'configure') {
      this.currentStep.set('select');
    }
  }

  canGoNext(): boolean {
    if (this.currentStep() === 'select') {
      return !!this.selectedTemplate();
    }
    if (this.currentStep() === 'configure') {
      return this.templateParameters().length > 0;
    }
    return true;
  }

  getStepTitle(): string {
    const titles = {
      select: 'Seleccionar Plantilla',
      configure: 'Configurar Parámetros',
      preview: 'Vista Previa'
    };
    return titles[this.currentStep()];
  }

  getProgressPercentage(): number {
    const steps = { select: 33, configure: 66, preview: 100 };
    return steps[this.currentStep()];
  }

  // Manejar creación de nueva plantilla
  onCreateTemplate(template: TemplateInfo): void {
    this.selectedTemplate.set(template);
    this.languageCode.set(template.language);
    this.currentStep.set('configure');
    this.showTemplateCreate.set(false);
    this.successMessage.set('Plantilla creada y lista para usar');
  }

  onCancelCreateTemplate(): void {
    this.showTemplateCreate.set(false);
  }

  openTemplateCreate(): void {
    this.showTemplateCreate.set(true);
  }

  private getTemplateBody(templateName: string): string {
    const templates: { [key: string]: string } = {
      'bienvenida': 'Hola {{1}}, bienvenido a nuestro servicio. Tu código de verificación es {{2}}.',
      'notificacion_pedido': 'Estimado {{1}}, su pedido #{{2}} ha sido confirmado. Total: {{3}}.',
      'recordatorio': 'Hola {{1}}, te recordamos que tienes una cita pendiente el {{2}} a las {{3}}.',
      'promocion_especial': 'Hola {{1}}, aprovecha nuestra promoción exclusiva con {{2}}% de descuento. Válido hasta {{3}}.'
    };
    return templates[templateName] || 'Plantilla sin contenido';
  }

  private extractRequiredParams(): number[] {
    if (!this.selectedTemplate()) return [];
    const body = this.selectedTemplate()!.components.find((c: any) => c.type === 'BODY');
    if (!body) return [];
    const matches = body.text.match(/\{\{\d+\}\}/g) || [];
    return matches.map((m: string) => parseInt(m.replace(/\{\{|\}\}/g, '')));
  }

  private isParameterValid(param: TemplateParameter): boolean {
    switch (param.type) {
      case 'text':
        return !!param.text && param.text.trim().length > 0;
      case 'currency':
        return !!(param.currency && param.currency.code && param.currency.amount_1000 !== undefined);
      case 'date_time':
        return !!(param.date_time && param.date_time.fallback_value);
      case 'image':
      case 'document':
      case 'video':
        const media = param[param.type];
        return !!(media && media.link);
      case 'location':
        return !!(param.location && param.location.latitude !== undefined && param.location.longitude !== undefined);
      default:
        return false;
    }
  }

  trackByFn(index: number): number {
    return index;
  }
}
