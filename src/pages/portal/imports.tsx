import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { IntellectSelect } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
  api,
  errorMessage,
  type ExportJob,
  type ImportJob,
  type ImportPreview,
  type ImportRowError,
} from '@/services/uid/api';
import {
  formatCount,
  formatDateTime,
  hasPermission,
  statusLabel,
} from '@/services/uid/format';
import { Field, MutedText, PageHeader, Panel } from './components/page';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  StatusBadge,
} from './components/state';
import { useMe } from './hooks';

const MAX_CSV_BYTES = 8 * 1024 * 1024;
const MAX_ERROR_ROWS = 50;

// labelKey 在渲染期经 t() 解析（词条见 src/pages/portal/locales）。
const IMPORT_KINDS = [
  { value: 'persons', labelKey: 'portal.imports.kindPersons' },
  { value: 'units', labelKey: 'portal.imports.kindUnits' },
];

const EXPORT_KINDS = ['persons', 'projects', 'units', 'classes', 'audit'];

const EXPORT_OPTIONS = EXPORT_KINDS.map((kind) => ({
  value: kind,
  label: kind,
}));

const PERSON_HEADER =
  'person_no,person_type,name,staff_no,student_no,email,title_code,department_id,position_code';
const UNIT_HEADER =
  'unit_code,name,short_name,category_code,parent_id,idp_projection';

function ImportErrorsTable({ errors }: { errors: ImportRowError[] }) {
  const { t } = useTranslation();
  const visible = errors.slice(0, MAX_ERROR_ROWS);
  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('portal.imports.colRow')}</TableHead>
            <TableHead>{t('portal.imports.colField')}</TableHead>
            <TableHead>{t('portal.imports.colError')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((row, index) => (
            <TableRow key={`${row.row}-${row.field ?? ''}-${index}`}>
              <TableCell>{row.row}</TableCell>
              <TableCell>{row.field || '—'}</TableCell>
              <TableCell className="text-state-error">{row.message}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {errors.length > MAX_ERROR_ROWS ? (
        <p className="mt-2 text-xs text-text-tertiary">
          {t('portal.imports.errorsTruncated', {
            limit: MAX_ERROR_ROWS,
            total: errors.length,
          })}
        </p>
      ) : null}
    </>
  );
}

export default function ImportsPage() {
  const { t } = useTranslation();
  const me = useMe();
  const canImport = hasPermission(me.permissions, 'system:import');
  const canExport = hasPermission(me.permissions, 'system:export');
  const canExportPII = hasPermission(me.permissions, 'person:pii:read');

  const [kind, setKind] = useState('persons');
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [job, setJob] = useState<ImportJob | null>(null);
  const [jobId, setJobId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [exportKind, setExportKind] = useState('persons');
  const [exportPII, setExportPII] = useState(false);
  const [exportJob, setExportJob] = useState<ExportJob | null>(null);
  const [exportLookupId, setExportLookupId] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  if (!canImport) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader
          title={t('portal.nav.imports')}
          description={t('portal.imports.descriptionForbidden')}
        />
        <ForbiddenState
          message={t('portal.imports.forbiddenMessage')}
          detail={t('portal.imports.forbiddenDetail')}
        />
      </div>
    );
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      setError(t('portal.imports.errorFileTooLarge'));
      return;
    }
    try {
      setCsv(await file.text());
      setFileName(file.name);
      setPreview(null);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function doPreview() {
    if (!csv.trim()) {
      setError(t('portal.imports.errorEmptyCsv'));
      return;
    }
    setBusy(true);
    setError(null);
    setJob(null);
    try {
      const result = await api.importPreview(kind, csv);
      setPreview(result.data);
    } catch (err) {
      setPreview(null);
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function doCommit() {
    if (!csv.trim()) {
      setError(t('portal.imports.errorEmptyCsv'));
      return;
    }
    if (!preview) {
      setError(t('portal.imports.errorNeedPreview'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.importCommit(kind, csv);
      setJob(result.data);
      setJobId(result.data.id);
      setPreview(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function lookupJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!jobId.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.getImport(jobId.trim());
      setJob(result.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function doExport() {
    setExportBusy(true);
    setExportError(null);
    try {
      const result = await api.createExport(
        exportKind,
        canExportPII && exportPII,
      );
      setExportJob(result.data);
      setExportLookupId(result.data.id);
    } catch (err) {
      setExportError(errorMessage(err));
    } finally {
      setExportBusy(false);
    }
  }

  async function lookupExport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!exportLookupId.trim()) return;
    setExportBusy(true);
    setExportError(null);
    try {
      const result = await api.getExport(exportLookupId.trim());
      setExportJob(result.data);
    } catch (err) {
      setExportError(errorMessage(err));
    } finally {
      setExportBusy(false);
    }
  }

  async function decideExport(decision: 'approve' | 'reject') {
    if (!exportJob) return;
    setExportBusy(true);
    setExportError(null);
    try {
      const result =
        decision === 'approve'
          ? await api.approveExport(exportJob.id)
          : await api.rejectExport(exportJob.id);
      setExportJob(result.data);
    } catch (err) {
      setExportError(errorMessage(err));
    } finally {
      setExportBusy(false);
    }
  }

  async function downloadExport(id: string) {
    setExportBusy(true);
    setExportError(null);
    try {
      await api.downloadExport(id);
    } catch (err) {
      setExportError(errorMessage(err));
    } finally {
      setExportBusy(false);
    }
  }

  function insertSample() {
    setCsv(`${kind === 'persons' ? PERSON_HEADER : UNIT_HEADER}\n`);
    setFileName('');
    setPreview(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.nav.imports')}
        description={t('portal.imports.description')}
      />

      <Panel
        title={t('portal.imports.csvImport')}
        extra={
          <Button variant="ghost" size="sm" onClick={insertSample}>
            {t('portal.imports.insertTemplate')}
          </Button>
        }
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void doPreview();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('portal.imports.importType')}>
              <IntellectSelect
                value={kind}
                onChange={(value) => {
                  setKind(String(value ?? ''));
                  setPreview(null);
                  setJob(null);
                }}
                options={IMPORT_KINDS.map((item) => ({
                  value: item.value,
                  label: t(item.labelKey),
                }))}
              />
            </Field>
            <Field label={t('portal.imports.csvFile')}>
              <input
                type="file"
                accept=".csv,text/csv"
                className="block w-full rounded-md border border-border-button bg-bg-input px-3 py-1.5 text-sm text-text-secondary file:mr-2 file:rounded-md file:border-0 file:bg-bg-secondary file:px-2 file:py-1 file:text-sm file:text-text-primary hover:file:bg-border-button"
                onChange={(event) => void readFile(event.target.files?.[0])}
              />
            </Field>
          </div>
          <Field
            label={
              fileName
                ? t('portal.imports.csvContentWithFile', { file: fileName })
                : t('portal.imports.csvContent')
            }
          >
            <Textarea
              value={csv}
              onChange={(event) => {
                setCsv(event.target.value);
                setPreview(null);
              }}
              placeholder={t('portal.imports.csvPlaceholder')}
              spellCheck={false}
              rows={8}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="outline" disabled={busy}>
              {busy
                ? t('portal.imports.processing')
                : t('portal.imports.precheck')}
            </Button>
            <Button
              type="button"
              disabled={busy || !preview}
              onClick={() => void doCommit()}
            >
              {t('portal.imports.commitImport')}
            </Button>
            {!preview ? (
              <MutedText>{t('portal.imports.previewHint')}</MutedText>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className="text-sm text-state-error">
              {error}
            </p>
          ) : null}
        </form>
      </Panel>

      {preview ? (
        <Panel
          title={t('portal.imports.precheckResult')}
          extra={
            <MutedText>
              {t('portal.imports.previewSummary', {
                total: preview.total,
                valid: preview.valid,
                invalid: preview.invalid,
              })}
            </MutedText>
          }
        >
          {preview.errors.length > 0 ? (
            <ImportErrorsTable errors={preview.errors} />
          ) : (
            <EmptyState
              title={t('portal.imports.precheckPassed')}
              description={t('portal.imports.precheckPassedDesc')}
            />
          )}
        </Panel>
      ) : null}

      {job ? (
        <Panel
          title={t('portal.imports.jobTitle', { id: job.id })}
          extra={<StatusBadge status={job.status} />}
        >
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              <div>
                <span className="text-xs text-text-secondary">
                  {t('portal.imports.labelType')}
                </span>
                <strong className="mt-1 block text-sm text-text-primary">
                  {job.kind}
                </strong>
              </div>
              <div>
                <span className="text-xs text-text-secondary">
                  {t('portal.imports.labelTotalRows')}
                </span>
                <strong className="mt-1 block text-sm text-text-primary">
                  {formatCount(job.total)}
                </strong>
              </div>
              <div>
                <span className="text-xs text-text-secondary">
                  {t('portal.imports.labelSuccess')}
                </span>
                <strong className="mt-1 block text-sm text-text-primary">
                  {formatCount(job.valid)}
                </strong>
              </div>
              <div>
                <span className="text-xs text-text-secondary">
                  {t('portal.imports.labelFailed')}
                </span>
                <strong className="mt-1 block text-sm text-text-primary">
                  {formatCount(job.invalid)}
                </strong>
              </div>
              <div>
                <span className="text-xs text-text-secondary">
                  {t('portal.imports.labelCreatedAt')}
                </span>
                <strong className="mt-1 block text-sm text-text-primary">
                  {formatDateTime(job.created_at)}
                </strong>
              </div>
            </div>
            {job.errors.length > 0 ? (
              <ImportErrorsTable errors={job.errors} />
            ) : null}
          </div>
        </Panel>
      ) : null}

      <Panel title={t('portal.imports.lookupImport')}>
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={lookupJob}
        >
          <Field label={t('portal.imports.jobId')} className="sm:flex-1">
            <Input
              value={jobId}
              onChange={(event) => setJobId(event.target.value)}
              placeholder={t('portal.imports.jobIdPlaceholder')}
            />
          </Field>
          <Button type="submit" variant="outline" disabled={busy}>
            {t('portal.imports.query')}
          </Button>
        </form>
      </Panel>

      {canExport ? (
        <Panel title={t('portal.imports.exportJobs')}>
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('portal.imports.exportType')}>
                <IntellectSelect
                  value={exportKind}
                  onChange={(value) => setExportKind(String(value ?? ''))}
                  options={EXPORT_OPTIONS}
                />
              </Field>
              {canExportPII ? (
                <div className="flex items-end gap-2 pb-1">
                  <Checkbox
                    id="export-pii"
                    checked={exportPII}
                    onCheckedChange={(checked) =>
                      setExportPII(checked === true)
                    }
                  />
                  <label
                    htmlFor="export-pii"
                    className="text-sm text-text-secondary"
                  >
                    {t('portal.imports.includePii')}
                  </label>
                </div>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={exportBusy} onClick={() => void doExport()}>
                {exportBusy
                  ? t('portal.imports.processing')
                  : t('portal.imports.createExport')}
              </Button>
            </div>
            {exportError ? (
              <p role="alert" className="text-sm text-state-error">
                {exportError}
              </p>
            ) : null}
            {exportJob ? (
              <div className="flex flex-col gap-3 rounded-md bg-bg-secondary p-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-text-secondary">
                    {t('portal.imports.taskNo', { id: exportJob.id })}
                  </span>
                  <StatusBadge status={exportJob.status} />
                  <span className="text-text-primary">
                    {t('portal.imports.jobType', { kind: exportJob.kind })}
                    {exportJob.pii ? t('portal.imports.withPii') : ''}
                  </span>
                </div>
                <p className="text-xs text-text-secondary">
                  {t('portal.imports.statusPrefix')}{' '}
                  {statusLabel(exportJob.status)}
                  {exportJob.approved_by
                    ? t('portal.imports.approvedBy', {
                        name: exportJob.approved_by,
                      })
                    : ''}
                  {exportJob.approved_at
                    ? ` · ${formatDateTime(exportJob.approved_at)}`
                    : ''}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {exportJob.status === 'completed' ? (
                    <Button
                      disabled={exportBusy}
                      onClick={() => void downloadExport(exportJob.id)}
                    >
                      {t('portal.imports.downloadCsv')}
                    </Button>
                  ) : null}
                  {exportJob.status === 'pending_approval' &&
                  (!exportJob.pii || canExportPII) ? (
                    <>
                      <Button
                        disabled={exportBusy}
                        onClick={() => void decideExport('approve')}
                      >
                        {t('portal.imports.approveAndGenerate')}
                      </Button>
                      <Button
                        variant="outline"
                        disabled={exportBusy}
                        onClick={() => void decideExport('reject')}
                      >
                        {t('portal.imports.reject')}
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </Panel>
      ) : null}

      {canExport ? (
        <Panel title={t('portal.imports.lookupExport')}>
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={lookupExport}
          >
            <Field
              label={t('portal.imports.exportJobId')}
              className="sm:flex-1"
            >
              <Input
                value={exportLookupId}
                onChange={(event) => setExportLookupId(event.target.value)}
                placeholder={t('portal.imports.exportJobIdPlaceholder')}
              />
            </Field>
            <Button type="submit" variant="outline" disabled={exportBusy}>
              {t('portal.imports.query')}
            </Button>
          </form>
        </Panel>
      ) : null}

      {busy ? <LoadingState label={t('portal.imports.loading')} /> : null}
      {error && !preview && !job ? <ErrorState message={error} /> : null}
    </div>
  );
}
