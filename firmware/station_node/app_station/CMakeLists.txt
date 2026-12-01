set(private_sources)
set(private_includes)
set(private_definitions)
set(private_compile_options)

ameba_list_append(private_sources
    app_main.c
)

ameba_list_append(private_includes
    ..
)

ameba_list_append(private_definitions
    AMEBA_RTOS_SDK=1
)

ameba_add_internal_library(app_station
    p_SOURCES
        ${private_sources}
    p_INCLUDES
        ${private_includes}
    p_DEFINITIONS
        ${private_definitions}
    p_COMPILE_OPTIONS
        ${private_compile_options}
)
