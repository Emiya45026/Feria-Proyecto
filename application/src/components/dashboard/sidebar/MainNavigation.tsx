
import React from "react";
import { MenuItem } from "./MenuItem";
import { mainMenuItems } from "./navigationData";
import { authService, canUseTechnicalFeatures } from "@/services/authService";

interface MainNavigationProps {
  collapsed: boolean;
}

export const MainNavigation: React.FC<MainNavigationProps> = ({ collapsed }) => {
  const canUseTech = canUseTechnicalFeatures(authService.getCurrentUser()?.role);
  const visibleItems = mainMenuItems.filter(
    (item) => !("technicalOnly" in item && item.technicalOnly) || canUseTech
  );

  return (
    <nav className="my-2 mx-1 py-1 px-1">
      {visibleItems.map((item) => (
        <MenuItem
          key={item.id}
          id={item.id}
          path={item.path}
          icon={item.icon}
          translationKey={item.translationKey}
          color={item.color}
          hasNavigation={item.hasNavigation}
          collapsed={collapsed}
        />
      ))}
    </nav>
  );
};