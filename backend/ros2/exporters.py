import yaml

def generate_nav2_yaml(robot_id: str, width: int, height: int) -> str:
    ns = robot_id.lower().replace("-", "_")
    cfg = {
        f"/{ns}/bt_navigator": {
            "ros__parameters": {
                "use_sim_time": True,
                "global_frame": "map",
                "robot_base_frame": f"{ns}/base_link",
                "odom_topic": f"/{ns}/odom",
                "bt_loop_duration": 10,
                "default_server_timeout": 20,
            }
        },
        f"/{ns}/controller_server": {
            "ros__parameters": {
                "use_sim_time": True,
                "controller_frequency": 20.0,
                "FollowPath": {
                    "plugin": "dwb_core::DWBLocalPlanner",
                    "max_vel_x": 1.2,
                    "max_vel_theta": 1.5,
                },
            }
        },
        f"/{ns}/global_costmap/global_costmap": {
            "ros__parameters": {
                "robot_radius": 0.35,
                "resolution": 0.05,
                "width": width,
                "height": height,
                "track_unknown_space": True,
                "plugins": ["static_layer", "obstacle_layer", "inflation_layer"],
            }
        },
    }
    return yaml.safe_dump(cfg, sort_keys=False)

def generate_rmf_fleet_yaml(robots: list, chargers: list) -> str:
    cfg = {
        "rmf_fleet": {
            "name": "fleetpulse_amr_fleet",
            "limits": {"linear": [1.2, 0.8], "angular": [1.5, 2.0]},
            "profile": {"footprint": 0.35, "vicinity": 0.55},
            "reversible": True,
            "battery_system": {"voltage": 48.0, "capacity": 60.0, "charging_current": 15.0},
            "mechanical_system": {"mass": 85.0, "moment_of_inertia": 12.0, "friction_coefficient": 0.22},
            "ambient_system": {"power": 25.0},
            "tool_system": {"power": 0.0},
            "recharge_threshold": 0.20,
            "recharge_soc": 0.95,
            "publish_fleet_state": 10.0,
            "robots": {
                r["id"]: {
                    "charger": f"charger_{i % max(1, len(chargers))}",
                    "responsive_wait": True,
                }
                for i, r in enumerate(robots)
            },
        }
    }
    return yaml.safe_dump(cfg, sort_keys=False)
