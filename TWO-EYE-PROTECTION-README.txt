ARGUS CONCURRENT TWO-EYE SCREENING REGRESSION TESTS

Adds PostgreSQL/SELECT-FOR-UPDATE concurrency tests for the existing safeguards.

File: diagnosis/schema.py. The relevant resolver locks an existing ScreeningSession
before persistence, rechecks for an existing eye after acquiring the lock, and
uses the unique_eye_per_screening_session database constraint as a final guard.

Tests use separate worker-thread database connections and synchronize mocked
inference so both requests reach persistence concurrently.

Expected:
1. Concurrent OD and OS submissions both succeed in the same session.
2. Concurrent duplicate OD submissions produce one success, one PredictionError,
   and exactly one saved record.

Run:
  
  source .argus_env/bin/activate # cd backend first
  python -m py_compile diagnosis/tests/test_prediction_concurrency.py
  python manage.py test diagnosis.tests.test_prediction_concurrency -v 2
  python manage.py test diagnosis.tests -v 2

Scope note: simultaneous initial submissions without a shared session_id are
not covered; safely grouping those requires a client-generated idempotency key.
