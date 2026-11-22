# Connecting the Colab model to the Carkaroo website

Four small steps. Nothing existing is replaced: `carkaroo` becomes a **new policy** next to `ml`, so you can switch back at any time.

## 1. Copy the files

From the Colab download (`carkaroo_export.zip`) and this folder:

```
models/carkaroo/carkaroo_bundle.joblib      <- from the zip
models/carkaroo/carkaroo_core.py            <- from the zip
models/carkaroo/carkaroo_brain.py           <- from the zip
models/carkaroo/model_card.json             <- from the zip (for the report / defense)
agv_brain/carkaroo_ai.py                    <- from this folder
tests/test_carkaroo_ai.py                   <- from this folder
```

Check that `pandas` is installed (`pip show pandas`). scikit-learn must be **1.9.1**, the version the notebook pinned.

## 2. `agv_brain/dispatcher.py` (4 small edits)

```python
POLICIES = ["ml", "carkaroo", "optimal", *BASELINES]          # 1) add "carkaroo"
```

In `Dispatcher.__init__`, right after `self.notes: list[str] = []`:

```python
        self.carkaroo = None                                   # 2)
        self._ai_reasons: list[str] = []
        if policy == "carkaroo":
            try:
                from agv_brain.carkaroo_ai import CarkarooAI
                self.carkaroo = CarkarooAI(ctx)
            except (FileNotFoundError, ImportError) as exc:
                self.policy = "weighted_rules"
                self.notes.append(f"Carkaroo model not available ({exc}); using the weighted rules instead.")
```

First lines of `Dispatcher.order`:

```python
        if self.policy == "carkaroo":                          # 3)
            ordered, self._ai_reasons = self.carkaroo.order(jobs, state)
            return ordered
```

In `Dispatcher.decide`, right after `decision.reasons = explain(self.ctx, jobs, state.car, plan)`:

```python
        if self.policy == "carkaroo":                          # 4)
            decision.reasons = self._ai_reasons + decision.reasons
```

## 3. `agv_brain/controller.py` (2 small edits)

In `on_stock`, right after `self.forecaster.update(station, material, now, stock)`:

```python
            if self.dispatcher.carkaroo:
                self.dispatcher.carkaroo.observe(station, material, now, stock)
```

In `snapshot`, just before `stations = {}`:

```python
            ai = self.dispatcher.carkaroo.view(self.state, now) if self.dispatcher.carkaroo else {}
```

and inside the `for mid, sm in st.materials.items():` loop, right after the `mats[mid] = {...}` assignment:

```python
                    if (sid, mid) in ai:
                        mats[mid]["ai"] = ai[(sid, mid)]       # risk, alarm, empty_p20_s / p50_s / p80_s
```

## 4. Run it

```
pytest tests/test_carkaroo_ai.py
```

Then start the app with the new policy (`App.start(policy="carkaroo")`; check `python scripts/run_app.py --help` for the flag name). The decision reasons now start with "Carkaroo: ..." and the dashboard state (`factory/ai/state`) carries an `ai` block for every station bin. Showing it on the dashboard (a risk % badge and a time-to-empty range per station) is the next step.

## Things to set with your team

* `damage_per_criticality` (default 10 per minute for a criticality-1 station) in `CarkarooAI(...)`. This turns the station's criticality into money. A real factory would supply true damage rates; for the demo, keep it and say so.
* There is no production plan input yet: the model treats usage as "as usual". The shift/orders inputs from the Setup page can be added later; the model already accepts them.
* Requests are still created by `need_detector`. Carkaroo decides the **order**. Letting the P20 forecast also trigger requests is a possible later change.
