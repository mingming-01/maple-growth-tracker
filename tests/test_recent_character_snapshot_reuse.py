"""최근 캐릭터 스냅샷 재사용 테스트."""
from datetime import datetime, timedelta, timezone
from unittest import TestCase
from unittest.mock import patch

from tracker.controller.history_controller import (
    _get_cached_current_ranking,
    _load_recent_character_basic_snapshot,
)


class RecentCharacterBasicSnapshotTests(TestCase):
    def setUp(self):
        self.now = datetime(2026, 11, 10, 4, 50, tzinfo=timezone.utc)
        self.snapshot = {
            "ocid": "ocid-123",
            "characterName": "오작크로아",
            "worldName": "크로아",
            "level": 290,
            "experience": 123456,
            "experienceRate": 45.6,
            "ranking": 1234,
            "rankingDate": "2026-11-10",
            "rankingDataStatus": "available",
        }

    @patch("tracker.controller.history_controller.load_api_snapshot")
    def test_reuses_recent_snapshot_when_ocid_and_name_match(self, load_snapshot):
        load_snapshot.return_value = (
            self.snapshot,
            self.now.isoformat(timespec="seconds"),
        )

        result = _load_recent_character_basic_snapshot(
            "오작크로아", "ocid-123", now=self.now
        )

        self.assertEqual(
            result,
            {
                "character_name": "오작크로아",
                "world_name": "크로아",
                "character_level": 290,
                "character_exp": 123456,
                "character_exp_rate": 45.6,
                "_growthSource": "character/basic",
                "_growthObservedAt": self.now.isoformat(timespec="seconds"),
                "ranking": 1234,
                "ranking_scope": "overall",
                "ranking_date": "2026-11-10",
                "ranking_data_status": "available",
            },
        )
        load_snapshot.assert_called_once_with("character:오작크로아")


    def test_reuses_fresh_process_profile_cache_before_persisted_snapshot(self):
        basic = {
            "character_name": "오작크로아",
            "world_name": "크로아",
            "character_level": 290,
            "character_exp": 123456,
            "character_exp_rate": 45.6,
            "character_class": "아크메이지(썬,콜)",
        }
        timestamp = self.now.isoformat(timespec="seconds")
        with (
            patch(
                "tracker.controller.history_controller.get_cache",
                return_value={"ocid": "ocid-123", "basic": basic},
            ),
            patch(
                "tracker.controller.history_controller.get_cache_timestamp",
                return_value=timestamp,
            ),
            patch("tracker.controller.history_controller.load_api_snapshot") as load_snapshot,
        ):
            result = _load_recent_character_basic_snapshot(
                "오작크로아", "ocid-123", now=self.now
            )

        self.assertEqual(result["character_name"], "오작크로아")
        self.assertEqual(result["world_name"], "크로아")
        self.assertEqual(result["character_level"], 290)
        self.assertEqual(result["_growthSource"], "character/basic")
        self.assertEqual(result["_growthObservedAt"], timestamp)
        load_snapshot.assert_not_called()

    @patch("tracker.controller.history_controller.load_api_snapshot")
    def test_rejects_snapshot_for_different_ocid(self, load_snapshot):
        load_snapshot.return_value = (
            self.snapshot,
            self.now.isoformat(timespec="seconds"),
        )

        result = _load_recent_character_basic_snapshot(
            "오작크로아", "different-ocid", now=self.now
        )

        self.assertIsNone(result)

    @patch("tracker.controller.history_controller.load_api_snapshot")
    def test_rejects_snapshot_for_different_character_name(self, load_snapshot):
        load_snapshot.return_value = (
            self.snapshot,
            self.now.isoformat(timespec="seconds"),
        )

        result = _load_recent_character_basic_snapshot(
            "다른캐릭터", "ocid-123", now=self.now
        )

        self.assertIsNone(result)

    @patch("tracker.controller.history_controller.load_api_snapshot")
    def test_rejects_expired_snapshot(self, load_snapshot):
        expired_at = self.now - timedelta(minutes=6)
        load_snapshot.return_value = (
            self.snapshot,
            expired_at.isoformat(timespec="seconds"),
        )

        result = _load_recent_character_basic_snapshot(
            "오작크로아", "ocid-123", now=self.now
        )

        self.assertIsNone(result)


    def test_reuses_only_available_current_ranking(self):
        basic = {
            "ranking": 1234,
            "ranking_scope": "overall",
            "ranking_date": self.now.date().isoformat(),
            "ranking_data_status": "available",
            "character_level": 290,
            "character_exp": 123456,
            "character_exp_rate": 45.6,
        }

        result = _get_cached_current_ranking(
            basic, self.now.date(), self.now.date()
        )

        self.assertEqual(
            result,
            {
                "ranking": 1234,
                "ranking_scope": "overall",
                "ranking_source_date": "2026-11-10",
                "character_level": 290,
                "character_exp": 123456,
                "character_exp_rate": 45.6,
                "_growthSource": "character/basic",
                "_growthObservedAt": None,
            },
        )

    def test_does_not_reuse_previous_day_fallback_as_todays_ranking(self):
        basic = {
            "ranking": 1234,
            "ranking_scope": "overall",
            "ranking_date": (self.now.date() - timedelta(days=1)).isoformat(),
            "ranking_data_status": "available",
        }

        self.assertIsNone(
            _get_cached_current_ranking(basic, self.now.date(), self.now.date())
        )

    def test_does_not_reuse_unknown_ranking_scope(self):
        basic = {
            "ranking": 1234,
            "ranking_scope": "job",
            "ranking_date": self.now.date().isoformat(),
            "ranking_data_status": "available",
        }

        self.assertIsNone(
            _get_cached_current_ranking(basic, self.now.date(), self.now.date())
        )

    def test_does_not_reuse_partial_or_missing_ranking(self):
        partial = {"ranking": 1234, "ranking_data_status": "partial"}
        missing = {"ranking_data_status": "available", "ranking": None}

        self.assertIsNone(
            _get_cached_current_ranking(partial, self.now.date(), self.now.date())
        )
        self.assertIsNone(
            _get_cached_current_ranking(missing, self.now.date(), self.now.date())
        )

    def test_does_not_reuse_ranking_for_historical_date(self):
        basic = {"ranking": 1234, "ranking_data_status": "available"}

        result = _get_cached_current_ranking(
            basic, self.now.date() - timedelta(days=1), self.now.date()
        )

        self.assertIsNone(result)

    @patch("tracker.controller.history_controller.load_api_snapshot")
    def test_rejects_snapshot_without_timestamp(self, load_snapshot):
        load_snapshot.return_value = (self.snapshot, None)

        result = _load_recent_character_basic_snapshot(
            "오작크로아", "ocid-123", now=self.now
        )

        self.assertIsNone(result)
