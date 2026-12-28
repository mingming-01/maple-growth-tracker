"""Fast profile endpoint and downstream enrichment reuse regression tests."""
import unittest
from unittest.mock import Mock, patch

from tracker import create_app


class CharacterProfileRouteTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app({
            "TESTING": True,
            "FLASK_SECRET_KEY": "test-character-profile-secret-32-chars",
            "GROWTH_DATABASE_URL": "",
        })
        self.client = self.app.test_client()
        self.basic = {
            "character_name": "밍득크로아",
            "character_class": "아크메이지(썬,콜)",
            "world_name": "크로아",
            "character_level": 297,
            "character_exp": 123456789,
            "character_exp_rate": 45.6,
            "character_image": None,
            "character_guild_name": "테스트길드",
        }
        self.rankings = {
            "ranking": 100,
            "worldRanking": 50,
            "jobWorldRanking": 10,
            "jobRanking": 20,
            "rankingDataStatus": "available",
            "rankingDate": "2026-12-29",
            "rankingApiStatuses": {},
            "rankingApiDiagnostics": {},
            "rankingWarnings": [],
        }

    def test_profile_is_displayable_before_ranking_and_power_are_requested(self):
        with (
            patch("tracker.controller.character_controller.api_request_limit_response", return_value=None),
            patch("tracker.controller.character_controller.resolve_character", return_value=(
                "sample-ocid", self.basic, Mock(status_code=200)
            )) as resolve,
            patch("tracker.controller.character_controller.get_character_rankings") as rankings,
            patch("tracker.controller.character_controller.get_current_combat_power") as power,
        ):
            response = self.client.get("/api/character-profile?name=밍득크로아")

        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertEqual(payload["characterName"], "밍득크로아")
        self.assertEqual(payload["ocid"], "sample-ocid")
        self.assertEqual(payload["level"], 297)
        self.assertEqual(payload["rankingDataStatus"], "pending")
        self.assertIsNone(payload["ranking"])
        self.assertIsNone(payload["currentCombatPower"])
        resolve.assert_called_once()
        rankings.assert_not_called()
        power.assert_not_called()

    def test_full_character_route_reuses_profile_basic_lookup(self):
        with (
            patch("tracker.controller.character_controller.api_request_limit_response", return_value=None),
            patch("tracker.controller.character_controller.resolve_character", return_value=(
                "sample-ocid", self.basic, Mock(status_code=200)
            )) as resolve,
            patch("tracker.controller.character_controller.get_character_rankings", return_value=self.rankings),
            patch("tracker.controller.character_controller.get_current_combat_power", return_value="123456789"),
            patch("tracker.controller.character_controller.record_best_combat_power", return_value={}),
            patch("tracker.controller.character_controller.save_api_snapshot", return_value=None),
        ):
            profile = self.client.get("/api/character-profile?name=밍득크로아")
            full = self.client.get("/api/character?name=밍득크로아")

        self.assertEqual(profile.status_code, 200)
        self.assertEqual(full.status_code, 200)
        payload = full.get_json()
        self.assertEqual(payload["ranking"], 100)
        self.assertEqual(payload["currentCombatPower"], "123456789")
        resolve.assert_called_once()


if __name__ == "__main__":
    unittest.main()
