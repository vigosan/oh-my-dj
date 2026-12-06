#include "rotation-engine.hpp"

#include <obs.h>
#include <obs-frontend-api.h>
#include <util/platform.h>

#include <string>

namespace ohmydj {

namespace {

std::string CurrentSceneName()
{
	obs_source_t *scene = obs_frontend_get_current_scene();
	if (!scene)
		return {};
	std::string name = obs_source_get_name(scene);
	obs_source_release(scene);
	return name;
}

void SetCurrentSceneByName(const std::string &name)
{
	obs_source_t *scene = obs_get_source_by_name(name.c_str());
	if (!scene)
		return;
	obs_frontend_set_current_scene(scene);
	obs_source_release(scene);
}

// Make `name` the active transition before the next scene switch. A blank name
// (or one OBS no longer knows) leaves the current transition untouched, so the
// switch falls back to whatever OBS has selected globally.
void ApplyTransitionByName(const std::string &name)
{
	if (name.empty())
		return;

	obs_frontend_source_list transitions = {};
	obs_frontend_get_transitions(&transitions);
	for (size_t i = 0; i < transitions.sources.num; ++i) {
		obs_source_t *t = transitions.sources.array[i];
		if (name == obs_source_get_name(t)) {
			obs_frontend_set_current_transition(t);
			break;
		}
	}
	obs_frontend_source_list_free(&transitions);
}

std::vector<std::string> ObsSceneNames()
{
	std::vector<std::string> names;
	char **scenes = obs_frontend_get_scene_names();
	if (scenes) {
		for (char **name = scenes; *name; ++name)
			names.emplace_back(*name);
		bfree(scenes);
	}
	return names;
}

std::string ConfigFilePath()
{
	char *profile = obs_frontend_get_current_profile_path();
	if (!profile)
		return {};
	std::string path = profile;
	path += "/oh-my-dj.json";
	bfree(profile);
	return path;
}

// Index of the enabled step showing `scene`. Disabled steps are invisible here,
// so switching to one by hand parks the rotation exactly as an unconfigured
// scene would.
int IndexOfScene(const std::vector<RotationStep> &steps, const std::string &scene)
{
	for (int i = 0; i < static_cast<int>(steps.size()); ++i) {
		if (steps[i].enabled && steps[i].scene == scene)
			return i;
	}
	return -1;
}

} // namespace

RotationEngine::RotationEngine(QObject *parent) : QObject(parent)
{
	timer_.setSingleShot(true);
	connect(&timer_, &QTimer::timeout, this, &RotationEngine::onTimeout);
}

void RotationEngine::setSteps(std::vector<RotationStep> steps)
{
	steps_ = std::move(steps);
	if (active())
		evaluate();
}

void RotationEngine::setEnabled(bool enabled)
{
	if (enabled_ == enabled)
		return;
	enabled_ = enabled;
	if (active())
		evaluate();
	else
		park();
}

void RotationEngine::setStreaming(bool streaming)
{
	if (streaming_ == streaming)
		return;
	streaming_ = streaming;
	if (active())
		evaluate();
	else
		park();
}

void RotationEngine::onSceneChanged()
{
	if (active())
		evaluate();
}

void RotationEngine::evaluate()
{
	const std::string scene = CurrentSceneName();

	// Ignore the scene change we triggered ourselves: its timer is already armed.
	if (expectingSelfSwitch_ && scene == pendingScene_) {
		expectingSelfSwitch_ = false;
		return;
	}

	const int index = IndexOfScene(steps_, scene);
	if (index >= 0)
		arm(index); // we are already on this scene; just start its timer
	else
		park();
}

void RotationEngine::arm(int index)
{
	paused_ = false;
	previous_ = -1;
	current_ = index;
	timer_.start(stepDurationMs(index));
	emit stepChanged(index);
}

// Milliseconds for one pass of the step: a fresh roll per pass, so ranged
// durations land somewhere new every time the scene comes around.
int RotationEngine::stepDurationMs(int index)
{
	long long ms = RandomizedSeconds(steps_[index], static_cast<long long>(rng_())) * 1000;
	if (ms < 1000)
		ms = 1000;
	return static_cast<int>(ms);
}

void RotationEngine::park()
{
	timer_.stop();
	paused_ = false;
	pausedRemainingMs_ = 0;
	previous_ = -1;
	if (current_ != -1) {
		current_ = -1;
		emit stepChanged(-1);
	}
}

int RotationEngine::nextIndex() const
{
	return shuffle_ ? -1 : ResolveNextIndex(WithoutMissingScenes(steps_, ObsSceneNames()), current_);
}

void RotationEngine::advance()
{
	const int count = static_cast<int>(steps_.size());
	const std::vector<RotationStep> available = WithoutMissingScenes(steps_, ObsSceneNames());
	int next;
	if (shuffle_) {
		const int roll = count > 0 ? static_cast<int>(rng_() % static_cast<unsigned>(count)) : 0;
		next = ResolveShuffleIndex(available, current_, previous_, roll);
	} else {
		next = ResolveNextIndex(available, current_);
	}
	if (next < 0) {
		park();
		return;
	}
	paused_ = false;
	previous_ = current_;
	current_ = next;
	pendingScene_ = steps_[next].scene;
	expectingSelfSwitch_ = true;
	ApplyTransitionByName(steps_[next].transition);
	SetCurrentSceneByName(pendingScene_);

	timer_.start(stepDurationMs(next));
	emit stepChanged(next);
}

void RotationEngine::onTimeout()
{
	if (!active() || current_ < 0 || paused_)
		return;
	advance();
}

void RotationEngine::skip()
{
	if (!active() || current_ < 0)
		return;
	advance();
}

void RotationEngine::setPaused(bool paused)
{
	if (paused_ == paused)
		return;

	if (paused) {
		if (!active() || current_ < 0)
			return; // nothing running to hold
		int ms = timer_.remainingTime();
		if (ms < 0)
			ms = stepDurationMs(current_);
		pausedRemainingMs_ = ms;
		timer_.stop();
		paused_ = true;
	} else {
		paused_ = false;
		if (active() && current_ >= 0) {
			int ms = pausedRemainingMs_ > 0 ? pausedRemainingMs_
							: stepDurationMs(current_);
			timer_.start(ms);
		}
		pausedRemainingMs_ = 0;
	}
	emit stepChanged(current_);
}

RotationConfig LoadRotationConfig()
{
	RotationConfig config;
	std::string path = ConfigFilePath();
	if (path.empty())
		return config;

	obs_data_t *root = obs_data_create_from_json_file_safe(path.c_str(), "bak");
	if (!root)
		return config;

	config.enabled = obs_data_get_bool(root, "enabled");
	config.shuffle = obs_data_get_bool(root, "shuffle");

	obs_data_array_t *arr = obs_data_get_array(root, "steps");
	if (arr) {
		const size_t n = obs_data_array_count(arr);
		for (size_t i = 0; i < n; ++i) {
			obs_data_t *o = obs_data_array_item(arr, i);
			obs_data_set_default_bool(o, "enabled", true);
			RotationStep step;
			step.scene = obs_data_get_string(o, "scene");
			step.amount = static_cast<int>(obs_data_get_int(o, "amount"));
			if (step.amount < 1)
				step.amount = 1;
			step.amountMax = static_cast<int>(obs_data_get_int(o, "amount_max"));
			if (step.amountMax < step.amount)
				step.amountMax = 0; // missing key or bad data => fixed duration
			step.unit = UnitFromInt(static_cast<int>(obs_data_get_int(o, "unit")));
			step.onExpire = obs_data_get_string(o, "on_expire");
			step.transition = obs_data_get_string(o, "transition");
			step.enabled = obs_data_get_bool(o, "enabled");
			config.steps.push_back(std::move(step));
			obs_data_release(o);
		}
		obs_data_array_release(arr);
	}
	obs_data_release(root);
	return config;
}

void SaveRotationConfig(const RotationConfig &config)
{
	std::string path = ConfigFilePath();
	if (path.empty())
		return;

	obs_data_t *root = obs_data_create();
	obs_data_set_bool(root, "enabled", config.enabled);
	obs_data_set_bool(root, "shuffle", config.shuffle);
	obs_data_array_t *arr = obs_data_array_create();
	for (const RotationStep &step : config.steps) {
		obs_data_t *o = obs_data_create();
		obs_data_set_string(o, "scene", step.scene.c_str());
		obs_data_set_int(o, "amount", step.amount);
		obs_data_set_int(o, "amount_max", step.amountMax);
		obs_data_set_int(o, "unit", static_cast<int>(step.unit));
		obs_data_set_string(o, "on_expire", step.onExpire.c_str());
		obs_data_set_string(o, "transition", step.transition.c_str());
		obs_data_set_bool(o, "enabled", step.enabled);
		obs_data_array_push_back(arr, o);
		obs_data_release(o);
	}
	obs_data_set_array(root, "steps", arr);
	obs_data_save_json_safe(root, path.c_str(), "tmp", "bak");
	obs_data_array_release(arr);
	obs_data_release(root);
}

} // namespace ohmydj
