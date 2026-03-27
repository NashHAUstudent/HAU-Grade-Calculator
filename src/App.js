import { useEffect, useMemo, useRef, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import './App.css';

const STORAGE_KEY = 'mag-sshift-grade-calculator-v1';

const clampScore = (value, max) => {
  const parsed = Number(value);

  if (Number.isNaN(parsed)) {
    return 0;
  }

  return Math.max(0, Math.min(parsed, max));
};

const average = (values) => {
  const numericValues = values.filter(
    (value) => typeof value === 'number' && !Number.isNaN(value)
  );

  if (!numericValues.length) {
    return 0;
  }

  return numericValues.reduce((sum, value) => sum + value, 0) / numericValues.length;
};

const toPercent = (score, max) => {
  if (typeof score === 'string' && score.trim().toUpperCase() === 'D') {
    return null;
  }

  const safeMax = Math.max(1, Number(max));
  return (clampScore(score, safeMax) / safeMax) * 100;
};

const toGradePoint = (transmutedValue) => {
  if (transmutedValue >= 97) return '1.00';
  if (transmutedValue >= 94) return '1.25';
  if (transmutedValue >= 91) return '1.50';
  if (transmutedValue >= 88) return '1.75';
  if (transmutedValue >= 85) return '2.00';
  if (transmutedValue >= 82) return '2.25';
  if (transmutedValue >= 79) return '2.50';
  if (transmutedValue >= 76) return '2.75';
  if (transmutedValue >= 75) return '3.00';
  return '5.00';
};

const defaultColumnByTerm = {
  prelim: { label: '', max: 100 },
  midterm: { label: '', max: 100 },
  finals: { label: '', max: 100 },
};

const makeColumn = (id, term, score = '', labelOverride) => ({
  id,
  term,
  label: labelOverride || defaultColumnByTerm[term].label,
  max: defaultColumnByTerm[term].max,
  score,
});

const defaultSettings = {
  name: 'HAU student',
  passingPercentAverage: 50,
  classStandingWeight: 60,
  examinationWeight: 40,
  prelimExamScore: '',
  midtermExamScore: '',
  finalsExamScore: '',
  prelimExamMax: 100,
  midtermExamMax: 100,
  finalsExamMax: 100,
};

const defaultTermEnabled = {
  prelim: true,
  midterm: false,
  finals: false,
};

const defaultPrelimColumns = [
  makeColumn(1, 'prelim'),
  makeColumn(2, 'prelim'),
  makeColumn(3, 'prelim'),
];

const defaultMidtermColumns = [
  makeColumn(4, 'midterm'),
  makeColumn(5, 'midterm'),
  makeColumn(6, 'midterm'),
];

const defaultFinalsColumns = [
  makeColumn(7, 'finals'),
];

const getStoredData = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (error) {
    return null;
  }
};

function App() {
  const nextId = useRef(20);
  const [storedData] = useState(getStoredData);
  const [isDarkMode, setIsDarkMode] = useState(Boolean(storedData?.isDarkMode));

  const [settings, setSettings] = useState({
    ...defaultSettings,
    ...(storedData?.settings || {}),
  });

  const [prelimColumns, setPrelimColumns] = useState(
    Array.isArray(storedData?.prelimColumns) && storedData.prelimColumns.length
      ? storedData.prelimColumns
      : defaultPrelimColumns
  );

  const [midtermColumns, setMidtermColumns] = useState(
    Array.isArray(storedData?.midtermColumns) && storedData.midtermColumns.length
      ? storedData.midtermColumns
      : defaultMidtermColumns
  );

  const [finalsColumns, setFinalsColumns] = useState(
    Array.isArray(storedData?.finalsColumns) && storedData.finalsColumns.length
      ? storedData.finalsColumns
      : defaultFinalsColumns
  );

  const [termEnabled, setTermEnabled] = useState({
    ...defaultTermEnabled,
    ...(storedData?.termEnabled || {}),
  });

  useEffect(() => {
    document.body.classList.toggle('dark-mode', isDarkMode);

    return () => {
      document.body.classList.remove('dark-mode');
    };
  }, [isDarkMode]);

  useEffect(() => {
    const payload = {
      isDarkMode,
      settings,
      prelimColumns,
      midtermColumns,
      finalsColumns,
      termEnabled,
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (error) {
      // Ignore storage failures (private mode/storage limits).
    }
  }, [
    isDarkMode,
    settings,
    prelimColumns,
    midtermColumns,
    finalsColumns,
    termEnabled,
  ]);

  const metrics = useMemo(() => {
    // Calculate examination average from prelim, midterm, and finals exams.
    const prelimExamPercentage = toPercent(settings.prelimExamScore, settings.prelimExamMax);
    const midtermExamPercentage = toPercent(settings.midtermExamScore, settings.midtermExamMax);
    const finalsExamPercentage = toPercent(settings.finalsExamScore, settings.finalsExamMax);
    const termExamAverages = {
      prelim: prelimExamPercentage,
      midterm: midtermExamPercentage,
      finals: finalsExamPercentage,
    };

    const activeTerms = ['prelim', 'midterm', 'finals'].filter((term) => termEnabled[term]);

    const columnsByTerm = {
      prelim: prelimColumns,
      midterm: midtermColumns,
      finals: finalsColumns,
    };

    // CSA must be cumulative by active period:
    // sum of all raw scores / sum of all perfect scores × 100
    let classStandingRawTotal = 0;
    let classStandingMaxTotal = 0;

    activeTerms.forEach((term) => {
      columnsByTerm[term].forEach((column) => {
        const raw = column.score;
        if (typeof raw !== 'number' || Number.isNaN(raw)) {
          return;
        }

        classStandingRawTotal += clampScore(raw, column.max);
        classStandingMaxTotal += Math.max(1, Number(column.max));
      });
    });

    const classStandingAverage =
      classStandingMaxTotal > 0
        ? (classStandingRawTotal / classStandingMaxTotal) * 100
        : 0;

    const examPercentage = average(
      activeTerms.map((term) => termExamAverages[term])
    );

    // Formula: (class standing avg × weight) + (exam score × weight)
    const computedAverage =
      (classStandingAverage * settings.classStandingWeight) / 100 +
      (examPercentage * settings.examinationWeight) / 100;

    const safePassingAverage = Math.max(1, Math.min(99, settings.passingPercentAverage));
    const transmutedRaw =
      ((computedAverage - safePassingAverage) / (100 - safePassingAverage)) * 25 + 75;
    const transmutedValue = Math.max(0, Math.min(100, Math.trunc(transmutedRaw)));

    return {
      classStandingAverage,
      examPercentage,
      computedAverage,
      transmutedValue,
      currentGrade: toGradePoint(transmutedValue),
      isPassing: computedAverage >= settings.passingPercentAverage,
    };
  }, [settings, prelimColumns, midtermColumns, finalsColumns, termEnabled]);

  const onSettingsChange = (field, max) => (event) => {
    const value = event.target.value;

    if (value === '') {
      setSettings((previous) => ({ ...previous, [field]: 0 }));
      return;
    }

    setSettings((previous) => ({
      ...previous,
      [field]: clampScore(value, max),
    }));
  };

  const onWeightChange = (field) => (event) => {
    const value = event.target.value;
    const weight = value === '' ? 0 : clampScore(value, 100);
    const otherField =
      field === 'classStandingWeight' ? 'examinationWeight' : 'classStandingWeight';

    setSettings((previous) => ({
      ...previous,
      [field]: weight,
      [otherField]: Math.max(0, 100 - weight),
    }));
  };

  const getSetterByTerm = (term) => {
    if (term === 'prelim') return setPrelimColumns;
    if (term === 'midterm') return setMidtermColumns;
    return setFinalsColumns;
  };

  const getColumnsByTerm = (term) => {
    if (term === 'prelim') return prelimColumns;
    if (term === 'midterm') return midtermColumns;
    return finalsColumns;
  };

  const updateColumnScore = (term, columnId, max) => (event) => {
    const rawValue = event.target.value.trim();
    const normalizedValue = rawValue.toUpperCase();

    let score = 0;

    if (normalizedValue.includes('D')) {
      score = 'D';
    } else if (rawValue !== '') {
      score = clampScore(rawValue, max);
    }

    getSetterByTerm(term)((columns) =>
      columns.map((column) =>
        column.id === columnId ? { ...column, score } : column
      )
    );
  };

  const updateColumnLabel = (term, columnId) => (event) => {
    const value = event.target.value;

    getSetterByTerm(term)((columns) =>
      columns.map((column) =>
        column.id === columnId ? { ...column, label: value } : column
      )
    );
  };

  const normalizeColumnLabel = (term, columnId) => (event) => {
    const value = event.target.value.trim().replace(/\s+/g, ' ');
    const fallback = defaultColumnByTerm[term].label;
    const label = value ? value.toUpperCase() : fallback;

    getSetterByTerm(term)((columns) =>
      columns.map((column) =>
        column.id === columnId ? { ...column, label } : column
      )
    );
  };

  const updateColumnMax = (term, columnId) => (event) => {
    const value = event.target.value;
    const max = value === '' ? 1 : Math.max(1, Number(value));

    getSetterByTerm(term)((columns) =>
      columns.map((column) =>
        column.id === columnId ? { ...column, max } : column
      )
    );
  };

  const addColumn = (term) => {
    const id = nextId.current;
    nextId.current += 1;

    getSetterByTerm(term)((columns) => {
      return [...columns, makeColumn(id, term, 0, '')];
    });
  };

  const onExamScoreChange = (field, maxField) => (event) => {
    const rawValue = event.target.value.trim();
    const normalizedValue = rawValue.toUpperCase();

    if (normalizedValue.includes('D')) {
      setSettings((previous) => ({
        ...previous,
        [field]: 'D',
      }));
      return;
    }

    if (rawValue === '') {
      setSettings((previous) => ({
        ...previous,
        [field]: 0,
      }));
      return;
    }

    setSettings((previous) => ({
      ...previous,
      [field]: clampScore(rawValue, previous[maxField]),
    }));
  };

  const removeColumn = (term) => {
    const columns = getColumnsByTerm(term);

    if (columns.length <= 1) {
      return;
    }

    getSetterByTerm(term)((previous) => previous.slice(0, -1));
  };

  const toggleTerm = (term) => {
    setTermEnabled((previous) => ({
      ...previous,
      [term]: !previous[term],
    }));
  };

  const handleReset = () => {
    setSettings(defaultSettings);
    setPrelimColumns(defaultPrelimColumns);
    setMidtermColumns(defaultMidtermColumns);
    setFinalsColumns(defaultFinalsColumns);
    setTermEnabled(defaultTermEnabled);
    
    // Clear localStorage
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      // Silently fail if localStorage is not available
    }
  };

  const renderTermHeaders = (term, columns, examMaxField) => {
    const enabled = termEnabled[term];
    const examTitle = `${term.toUpperCase()} EXAM`;

    return (
      <>
        {columns.map((column, index) => (
          <th key={column.id} className={`editable-header-cell ${enabled ? '' : 'locked-term'}`}>
        <input
          className="header-name-input"
          type="text"
          value={column.label}
          onChange={updateColumnLabel(column.term, column.id)}
          onBlur={normalizeColumnLabel(column.term, column.id)}
          aria-label={`Column name ${index + 1}`}
          disabled={!enabled}
        />
        <small className="header-meta">
          MAX
          <input
            className="header-max-input"
            type="number"
            min="1"
            value={column.max}
            onChange={updateColumnMax(column.term, column.id)}
            aria-label={`Max score ${index + 1}`}
            disabled={!enabled}
          />
        </small>
      </th>
        ))}
        <th className={`editable-header-cell exam-header-cell ${enabled ? '' : 'locked-term'}`}>
          {examTitle}
          <small className="header-meta">
            MAX
            <input
              className="header-max-input"
              type="number"
              min="1"
              step="1"
              value={settings[examMaxField]}
              onChange={onSettingsChange(examMaxField, 1000)}
              aria-label={`${examTitle} max`}
              disabled={!enabled}
            />
          </small>
        </th>
      </>
    );
  };

  const renderTermInputs = (term, columns, examScoreField, examMaxField) => {
    const enabled = termEnabled[term];

    return (
      <>
        {columns.map((column) => (
          <td key={column.id} className={enabled ? '' : 'locked-term'}>
            <input
              className="table-input"
              type="text"
              inputMode="decimal"
              value={column.score}
              onChange={updateColumnScore(term, column.id, column.max)}
              disabled={!enabled}
            />
          </td>
        ))}
        <td className={enabled ? '' : 'locked-term'}>
          <input
            className="table-input"
            type="text"
            inputMode="decimal"
            value={settings[examScoreField]}
            onChange={onExamScoreChange(examScoreField, examMaxField)}
            placeholder={`${term} exam`}
            disabled={!enabled}
          />
        </td>
      </>
    );
  };

  const renderTermTitle = (title, term, count) => (
    <th colSpan={count + 1}>
      <div className="term-title">
        <span>{title}</span>
        <div className="term-buttons">
          <button
            type="button"
            onClick={() => addColumn(term)}
            aria-label={`Add ${title} column`}
            disabled={!termEnabled[term]}
          >
            +
          </button>
          <button
            type="button"
            onClick={() => removeColumn(term)}
            aria-label={`Remove ${title} column`}
            disabled={count <= 1 || !termEnabled[term]}
          >
            -
          </button>
          {term !== 'prelim' && (
            <button
              type="button"
              className={`term-toggle ${termEnabled[term] ? 'active' : 'inactive'}`}
              onClick={() => toggleTerm(term)}
              aria-label={`${termEnabled[term] ? 'Disable' : 'Enable'} ${title}`}
              title={`${termEnabled[term] ? 'Enabled' : 'Disabled'} in computation`}
            >
              •
            </button>
          )}
        </div>
      </div>
    </th>
  );

  const renderMobileTermCard = (title, term, columns, examScoreField, examMaxField) => {
    const enabled = termEnabled[term];

    return (
      <section className={`mobile-term-card ${enabled ? '' : 'locked-term'}`}>
        <div className="mobile-term-header">
          <h3>{title}</h3>
          <div className="mobile-term-actions">
            <button
              type="button"
              onClick={() => addColumn(term)}
              aria-label={`Add ${title} column`}
              disabled={!enabled}
            >
              +
            </button>
            <button
              type="button"
              onClick={() => removeColumn(term)}
              aria-label={`Remove ${title} column`}
              disabled={columns.length <= 1 || !enabled}
            >
              -
            </button>
            {term !== 'prelim' && (
              <button
                type="button"
                className={`term-toggle ${termEnabled[term] ? 'active' : 'inactive'}`}
                onClick={() => toggleTerm(term)}
                aria-label={`${termEnabled[term] ? 'Disable' : 'Enable'} ${title}`}
              >
                •
              </button>
            )}
          </div>
        </div>

        {columns.map((column, index) => (
          <div key={column.id} className="mobile-score-row">
            <label className="mobile-row-label">Activity Title</label>
            <input
              className="mobile-name-input"
              type="text"
              value={column.label}
              onChange={updateColumnLabel(term, column.id)}
              onBlur={normalizeColumnLabel(term, column.id)}
              placeholder="Type activity name"
              aria-label={`${title} column ${index + 1} name`}
              disabled={!enabled}
            />
            <div className="mobile-score-controls">
              <label className="mobile-input-group">
                <span className="mobile-mini-label">Max</span>
                <input
                  className="mobile-max-input"
                  type="number"
                  min="1"
                  value={column.max}
                  onChange={updateColumnMax(term, column.id)}
                  aria-label={`${title} column ${index + 1} max`}
                  disabled={!enabled}
                />
              </label>
              <label className="mobile-input-group">
                <span className="mobile-mini-label">Score</span>
                <input
                  className="table-input"
                  type="text"
                  inputMode="decimal"
                  value={column.score}
                  onChange={updateColumnScore(term, column.id, column.max)}
                  placeholder="Enter score"
                  aria-label={`${title} column ${index + 1} score`}
                  disabled={!enabled}
                />
              </label>
            </div>
          </div>
        ))}

        <div className="mobile-score-row mobile-exam-row">
          <label className="mobile-row-label">{`${title} Exam`}</label>
          <div className="mobile-score-controls">
            <label className="mobile-input-group">
              <span className="mobile-mini-label">Max</span>
              <input
                className="mobile-max-input"
                type="number"
                min="1"
                step="1"
                value={settings[examMaxField]}
                onChange={onSettingsChange(examMaxField, 1000)}
                aria-label={`${title} exam max`}
                disabled={!enabled}
              />
            </label>
            <label className="mobile-input-group">
              <span className="mobile-mini-label">Score</span>
              <input
                className="table-input"
                type="text"
                inputMode="decimal"
                value={settings[examScoreField]}
                onChange={onExamScoreChange(examScoreField, examMaxField)}
                placeholder="Enter exam score"
                aria-label={`${title} exam score`}
                disabled={!enabled}
              />
            </label>
          </div>
        </div>
      </section>
    );
  };

  return (
    <div className="page-shell">
      <main className="grade-card">
        <div className="card-header">
          <h1 className="card-title">Mag sshift naba'ko?</h1>
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setIsDarkMode((previous) => !previous)}
            aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDarkMode ? (
              <>
                <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
                  <path d="M12 4a1 1 0 0 1 1 1v1a1 1 0 1 1-2 0V5a1 1 0 0 1 1-1Zm0 13a1 1 0 0 1 1 1v1a1 1 0 1 1-2 0v-1a1 1 0 0 1 1-1Zm8-5a1 1 0 0 1-1 1h-1a1 1 0 1 1 0-2h1a1 1 0 0 1 1 1ZM7 12a1 1 0 0 1-1 1H5a1 1 0 1 1 0-2h1a1 1 0 0 1 1 1Zm10.36 5.95a1 1 0 0 1-1.41 0l-.71-.71a1 1 0 1 1 1.41-1.41l.71.7a1 1 0 0 1 0 1.42Zm-8.49-8.48a1 1 0 0 1-1.41 0l-.71-.71a1 1 0 0 1 1.41-1.41l.71.7a1 1 0 0 1 0 1.42Zm8.49-2.12a1 1 0 0 1 0 1.41l-.71.71a1 1 0 1 1-1.41-1.41l.7-.71a1 1 0 0 1 1.42 0Zm-8.49 8.49a1 1 0 0 1 0 1.41l-.71.71a1 1 0 1 1-1.41-1.41l.7-.71a1 1 0 0 1 1.42 0ZM12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z" />
                </svg>
                <span>Light Mode</span>
              </>
            ) : (
              <>
                <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
                  <path d="M14.5 3.5a1 1 0 0 1 .9 1.43A8 8 0 1 0 19.07 15a1 1 0 0 1 1.43.9A10 10 0 1 1 13.6 3.07a1 1 0 0 1 .9.43Z" />
                </svg>
                <span>Dark Mode</span>
              </>
            )}
          </button>
        </div>

        <div className="desktop-layout">
          <div className="table-wrap">
            <table className="grade-table" aria-label="Grade calculator table">
            <thead>
              <tr>
                <th rowSpan="2" className="name-col">NAME</th>
                {renderTermTitle('PRELIM', 'prelim', prelimColumns.length)}
                {renderTermTitle('MIDTERM', 'midterm', midtermColumns.length)}
                {renderTermTitle('FINALS', 'finals', finalsColumns.length)}
                <th rowSpan="2">CLASS STANDING AVERAGE</th>
                <th rowSpan="2">EXAMINATION AVERAGE</th>
                <th rowSpan="2">COMPUTED AVERAGE</th>
                <th rowSpan="2">TRANSMUTED VALUE</th>
                <th rowSpan="2">CURRENT GRADE</th>
              </tr>
              <tr>
                {renderTermHeaders('prelim', prelimColumns, 'prelimExamMax')}
                {renderTermHeaders('midterm', midtermColumns, 'midtermExamMax')}
                {renderTermHeaders('finals', finalsColumns, 'finalsExamMax')}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="name-cell">
                  <input
                    className="name-input"
                    type="text"
                    value={settings.name}
                    onChange={(event) =>
                      setSettings((previous) => ({
                        ...previous,
                        name: event.target.value,
                      }))
                    }
                  />
                </td>

                {renderTermInputs('prelim', prelimColumns, 'prelimExamScore', 'prelimExamMax')}
                {renderTermInputs('midterm', midtermColumns, 'midtermExamScore', 'midtermExamMax')}
                {renderTermInputs('finals', finalsColumns, 'finalsExamScore', 'finalsExamMax')}

                <td>{metrics.classStandingAverage.toFixed(4)}</td>
                <td>{metrics.examPercentage.toFixed(4)}</td>
                <td>{metrics.computedAverage.toFixed(4)}</td>
                <td>{metrics.transmutedValue}</td>
                <td>{metrics.currentGrade}</td>
              </tr>
            </tbody>
            </table>
          </div>

          <section className="weights-wrap" aria-label="Grade weighting options">
            <table className="weights-table">
              <tbody>
                <tr>
                  <td>Passing Percent Average:</td>
                  <td>
                    <input
                      className="weight-input"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={settings.passingPercentAverage}
                      onChange={onSettingsChange('passingPercentAverage', 100)}
                    />
                  </td>
                </tr>
                <tr>
                  <td>Share in Grade Computation:</td>
                  <td></td>
                </tr>
                <tr>
                  <td className="indent-label">Class Standing Weight (%)</td>
                  <td>
                    <input
                      className="weight-input"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={settings.classStandingWeight}
                      onChange={onWeightChange('classStandingWeight')}
                    />
                  </td>
                </tr>
                <tr>
                  <td className="indent-label">Examination Weight (%)</td>
                  <td>
                    <input
                      className="weight-input"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={settings.examinationWeight}
                      onChange={onWeightChange('examinationWeight')}
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
        </div>

        <section className="mobile-layout" aria-label="Mobile grade calculator">
          <section className="mobile-name-card">
            <label>Name</label>
            <input
              className="name-input"
              type="text"
              value={settings.name}
              onChange={(event) =>
                setSettings((previous) => ({
                  ...previous,
                  name: event.target.value,
                }))
              }
            />
          </section>

          {renderMobileTermCard('PRELIM', 'prelim', prelimColumns, 'prelimExamScore', 'prelimExamMax')}
          {renderMobileTermCard('MIDTERM', 'midterm', midtermColumns, 'midtermExamScore', 'midtermExamMax')}
          {renderMobileTermCard('FINALS', 'finals', finalsColumns, 'finalsExamScore', 'finalsExamMax')}

          <section className="mobile-weights-card">
            <h3>Weights</h3>
            <div className="mobile-weight-row">
              <label>Passing Percent Average</label>
              <input
                className="weight-input"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={settings.passingPercentAverage}
                onChange={onSettingsChange('passingPercentAverage', 100)}
              />
            </div>
            <div className="mobile-weight-row">
              <label>Class Standing Weight (%)</label>
              <input
                className="weight-input"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={settings.classStandingWeight}
                onChange={onWeightChange('classStandingWeight')}
              />
            </div>
            <div className="mobile-weight-row">
              <label>Examination Weight (%)</label>
              <input
                className="weight-input"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={settings.examinationWeight}
                onChange={onWeightChange('examinationWeight')}
              />
            </div>
          </section>
        </section>

        <section className="final-grade-panel" aria-label="Final grade result">
          <span>Final Grade</span>
          <strong>{metrics.currentGrade}</strong>
          <small>Class Standing Average: {metrics.classStandingAverage.toFixed(2)}%</small>
          <small>Examination Average: {metrics.examPercentage.toFixed(2)}%</small>
          <small>Computed Average: {metrics.computedAverage.toFixed(2)}%</small>
          <small>Transmuted Value: {metrics.transmutedValue}</small>
          <small>{metrics.isPassing ? 'Status: PASSED' : 'Status: FAILED'}</small>
                  <button
                    type="button"
                    className="reset-button"
                    onClick={handleReset}
                    title="Reset all grades and assessments"
                    aria-label="Reset calculator"
                  >
                    ↻
                  </button>
        </section>

        <p className="formula-note">
          Use + and - to edit columns. Use the dot toggle on MIDTERM and FINALS to include or disregard them.
        </p>
        <footer className="app-footer">
          
          <p className="app-footer-note">
            This website is unofficial and is not affiliated with Holy Angel University.
          </p>
          <p className="app-footer-note">
            For concerns, feedback, or bug reports, please message me on Facebook:
          </p>
          <a
            className="app-footer-link"
            href="https://www.facebook.com/nashmercado091"
            target="_blank"
            rel="noreferrer"
          >
            Nash Joacquin M. Cristobal
          </a>
        </footer>
      </main>
      <Analytics />
    </div>
  );
}

export default App;
